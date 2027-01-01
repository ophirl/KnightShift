import { Chess } from '../../libs/chess.js';
import { isNormalStart } from '../utils/startPosition.js';
import { onlineEval } from '../evaluation/OnlineEval.js';

import { Chessboard } from './board/Chessboard.js';
import { MoveTree } from './moves/MoveTree.js';
import { MoveNavigator } from './moves/MoveNavigator.js';
import { EvaluationQueue } from '../evaluation/EvaluationQueue.js';

import { GamesList } from './games/GamesList.js';
import { GameStats } from './report/GameStats.js';
import { GameGraph } from './report/GameGraph.js';
import { EvaluationBar } from './board/EvaluationBar.js';
import { EngineLines } from './moves/EngineLines.js';
import { MoveInformation } from './moves/MoveInformation.js';
import { KeyMoments } from './moves/KeyMoments.js';
import { Clock } from './board/Clock.js';

import { MoveEvaluator } from '../evaluation/MoveEvaluator.js';
import { Classification } from '../classification/MoveClassifier.js';
import { SidebarOverlay } from './report/SidebarOverlay.js';
import { SettingsMenu } from './settings/SettingsMenu.js';
import { PositionFacts } from './moves/PositionFacts.js';
import { Nameplates } from './report/Nameplates.js';
import { DossierPanel } from './report/DossierPanel.js';
import { CommandRunner } from '../commands/CommandRunner.js';

/**
 * Manages UI interactions and board state
 */
export class ChessUI {
    /**
     * Initializes the Chess UI
     * @param {Board} board - The chess board instance
     * @param {MoveTree} moveTree - The move tree instance
     */
    constructor() {
        this.chess = new Chess();
        this.settingsMenu = new SettingsMenu('.settings-menu-container');
        onlineEval.setEnabledFn(() => this.settingsMenu.getSettingValue('onlineEngine') !== false);
        
        // Load the board with settings from cookies
        this.board = new Chessboard("#chessboard", {
            theme: {
                boardDarkSquareColor: this.settingsMenu.getSettingValue('theme.boardDarkSquareColor') || '#769656',
                boardLightSquareColor: this.settingsMenu.getSettingValue('theme.boardLightSquareColor') || '#eeeed2',
                pieceFolderName: this.settingsMenu.getSettingValue('pieceTheme') || 'staunty'
            },
            showBoardLabels: this.settingsMenu.getSettingValue('theme.boardLabels') === 'letter' || true
        }, this.chess);

        this.settingsMenu.init(this.board);
        DossierPanel.bind(this);
        this.board.setOption({ isInteractive: false });

        this.commands = new CommandRunner(this);
        this.commands.bindUI();

        this.moveTree = new MoveTree();
        this.moveNavigator = new MoveNavigator(this);
        this.evaluationQueue = new EvaluationQueue(this.settingsMenu);

        this.gamesList = new GamesList();

        GameGraph.render();
        GameGraph.setClickCallback((clickedMove) => {
            // Find the move index in the analysis moves array
            const moveIndex = this.analysis?.moves?.indexOf(clickedMove);
            if (moveIndex !== undefined && moveIndex >= 0) {
                // Map to mainline index (add 1 because mainline[0] is root)
                const mainlineIndex = moveIndex + 1;
                if (mainlineIndex < this.moveTree.mainline.length) {
                    const targetNode = this.moveTree.mainline[mainlineIndex];
                    this.moveNavigator.handleTreeNodeClick(targetNode);
                }
            }
        });

        GameStats.render();
        EvaluationBar.updateEvaluationBar();
        MoveInformation.updateMoveInfo(this.moveTree.mainline[0], this.moveTree.mainline[0]);
        EngineLines.updateEngineLines(this.moveTree.mainline[0],
            this.moveTree,
            (node) => this.moveNavigator.handleTreeNodeClick(node),
            (node, resultFen, prevFen) => this.moveNavigator.queueMoveForEvaluation(node, resultFen, prevFen)
        );
        
        // Initialize clocks to default state
        Clock.resetClocks();
    }

    /** Which side the person using the app played: 'white', 'black' or null (not set). */
    getUserSide() {
        const v = $('#user-side').val();
        return v === 'white' || v === 'black' ? v : null;
    }

    async load(game) {
        this.facts = null;
        Nameplates.clear();
        if (this.coach) this.coach.onGameLoaded();
        DossierPanel.setEnabled(false);
        PositionFacts.render(null, -1);
        this.moveNavigator.handleRestart();

        this.game = game;

        this.moveTree.buildFromPGN(this.game.pgn, this.chess);
        this.moveNavigator.updateProgress();

        // Set initial clocks before analysis starts
        Clock.setInitialClocks(this.moveTree, this.game.pgn);

        // A game with no moves (a plain visit) needs no "Analyzing Game" screen
        const hasMoves = this.moveTree.mainline.length > 1;
        if (hasMoves) {
            SidebarOverlay.show();
            SidebarOverlay.startFactCycling();
            SidebarOverlay.updateEvaluationProgress(0);
        } else {
            SidebarOverlay.hide();
            SidebarOverlay.stopFactCycling();
            SidebarOverlay.isAnalysisOverlayActive = false;
            $('.analysis-overlay, .board-overlay').removeClass('active');
            $('.tab-content, .bottom-content').removeClass('blur-content');
        }

        this.board.fen(this.moveTree.mainline[0].fen);

        // Flip to face the username player
        const userIsBlack = this.game.username.toLowerCase() === this.game.black.name.toLowerCase();
        if (userIsBlack) {
            this.moveNavigator.handleFlipBoard();
        }
        // The app knows which player is the user, so set "I played" by itself (the coach had to ask)
        const me = String(this.game.username || '').toLowerCase();
        if (me && userIsBlack) $('#user-side').val('black');
        else if (me && me === String(this.game.white?.name || '').toLowerCase()) $('#user-side').val('white');

        if (hasMoves) {
            // Board first: a newly loaded game opens on the board, not on the list it came from
            window.scrollTo({ top: 0, behavior: 'instant' });
            $('.analysis-overlay').addClass('active');
            $('.tab-content, .bottom-content').addClass('blur-content');
            $('#summary-key-moments').empty();
        }
        this.board.setOption({ isInteractive: false });

        const engineType = this.settingsMenu.getSettingValue('engineType');
        const engineDepth = this.settingsMenu.getSettingValue('engineDepth') || 14;

        const analysis = await MoveEvaluator.analyzeGame(
            this.game, 
            (progress) => {
                if (hasMoves) SidebarOverlay.updateEvaluationProgress(progress);
            },
            { engineType, engineDepth }
        );

        this.board.setOption({ isInteractive: true });

        // Store analysis for click callback
        this.analysis = analysis;
        this.facts = analysis.facts || null;
        this.dossierInfo = { engineLabel: analysis.moves[0]?.engine, depth: Number(engineDepth) };
        DossierPanel.setEnabled(!!this.facts);
        PositionFacts.render(this.facts, 0);

        SidebarOverlay.hide();
        SidebarOverlay.stopFactCycling();
    
        MoveEvaluator.applyClassificationsToMoveTree(this.moveTree, analysis.moves);
        const root = this.moveTree.mainline[0];
        if (analysis.start && !isNormalStart(root.fen)) {
            root.evaluatedMove = analysis.start;
            const top = analysis.start.lines.find(l => l.id === 1);
            if (top) { root.evalScore = top.score; root.evalType = top.type || 'cp'; }
        }
        GameGraph.setAnalysis(analysis);
        GameStats.render('.game-stats', analysis, game.white.name, game.black.name);
        KeyMoments.renderSummary('#summary-key-moments', this.moveTree);
        Nameplates.render(analysis, game);
        MoveInformation.updateMoveInfo(this.moveTree.mainline[0], this.moveTree.mainline[0], this.moveTree);

        this.moveTree.render('move-tree', (node) => {
            this.moveNavigator.handleTreeNodeClick(node);
        });

        $('.analysis-overlay').removeClass('active');
        $('.tab-content, .bottom-content').removeClass('blur-content');

        // Initialize clocks
        Clock.updateFromMoveTree(this.moveTree, this.board.flipped, this.game?.pgn);

        if (!this.eventHandlersSetup) {
            this.moveNavigator.setupEventHandlers();
            this.eventHandlersSetup = true;
        }
    }

    async cacheClassifications() {
        const classifications = Object.entries(Classification);
        const loadPromises = [];

        // Set up all classification loading in parallel
        $.each(classifications, (_, classif) => {
            const path = classif[1].src;
            const type = classif[1].type;

            const promise = $.ajax({
                url: path,
                dataType: 'text'
            })
            .then(svgText => {
                // Convert SVG to base64 data URI
                const base64 = btoa(unescape(encodeURIComponent(svgText)));
                const dataUri = `data:image/svg+xml;base64,${base64}`;

                // Create and cache the image
                const $img = $('<img>', {
                    src: dataUri,
                    class: 'move-icon',
                    alt: type
                })[0]; // Get the DOM element

                Classification[classif[0]].cachedImg = $img;
                return type;
            })
            .catch(error => {
                console.error(`Failed to load ${path}:`, error);
                return null;
            });

            loadPromises.push(promise);
        });

        // Wait for all classifications to load
        await Promise.allSettled(loadPromises);
    }
}