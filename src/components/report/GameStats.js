import { Classification } from '../../classification/MoveClassifier.js';
import { escapeHtml } from '../../utils/escapeHtml.js';

/**
 * GameStats utility class for displaying player statistics comparison
 */
export class GameStats {
    /**
     * Renders the game statistics UI to the specified container
     * @param {jQuery|string} container - The container element or selector
     * @param {Object} analysis - The game analysis data
     * @param {string} whiteName - White player name
     * @param {string} blackName - Black player name
     */
    static render(container = '.game-stats', analysis, whiteName = 'White', blackName = 'Black') {
        if (!analysis) {
            // Empty analysis
            analysis = {
                white: {
                    accuracy: 0,
                    counts: {},
                    elo: 0
                },
                black: {
                    accuracy: 0,
                    counts: {},
                    elo: 0
                },
                phaseClassifications: {
                    white: {
                        opening: Classification.GOOD,
                        middlegame: Classification.GOOD,
                        endgame: Classification.GOOD
                    },
                    black: {
                        opening: Classification.GOOD,
                        middlegame: Classification.GOOD,
                        endgame: Classification.GOOD
                    }
                }
            }
        }

        const $container = $(container);
        $container.empty();
        
        const statsContainer = $('<div class="stats-comparison"></div>');
        
        const phaseClassifications = analysis.phaseClassifications;

        // Add all sections
        statsContainer
            .append(this.createPlayersHeader(whiteName, blackName))
            .append('<hr class="stats-divider">')
            .append(this.createAccuracyRow(analysis))
            .append('<hr class="stats-divider">')
            .append(this.createMovesSection(analysis))
            .append('<hr class="stats-divider">')
            .append(this.createStatsRow('Game Rating', 
                this.formatElo(analysis.white.elo), 
                this.formatElo(analysis.black.elo), 
                true).addClass('stats-elo'))
            .append(this.createPhaseClassificationsRow('Opening', phaseClassifications?.white?.opening, phaseClassifications?.black?.opening, false))
            .append(this.createPhaseClassificationsRow('Middlegame', phaseClassifications?.white?.middlegame, phaseClassifications?.black?.middlegame, false))
            .append(this.createPhaseClassificationsRow('Endgame', phaseClassifications?.white?.endgame, phaseClassifications?.black?.endgame, false));

        // Opening, Tactics and Strategy ratings (Chess.com's "Advanced Stats"), from skillRatings.js
        const skills = analysis.skills;
        if (skills) {
            statsContainer.append('<div class="stats-skills-title">Advanced Stats</div>');
            [['Opening', 'opening'], ['Tactics', 'tactics'], ['Strategy', 'strategy']].forEach(([label, key]) => {
                statsContainer.append(this.createSkillRow(label, skills.white?.[key], skills.black?.[key]));
            });
        }



        $container.append(statsContainer);
    }

    /**
     * Creates the players header row
     * @param {string} whiteName - White player name
     * @param {string} blackName - Black player name
     * @returns {jQuery} The players header element
     */
    /** Estimated Elo rounded up to tens; a dash when there is no number (never a made-up 1400). */
    static formatElo(elo) {
        return Number.isFinite(elo) && elo > 0 ? Math.ceil(elo / 10) * 10 : '–';
    }

    /** The accuracy row; the Rooster Club design draws each box as a ring filled to the accuracy (--pct). */
    static createAccuracyRow(analysis) {
        const w = (analysis.white.accuracy * 100).toFixed(1);
        const b = (analysis.black.accuracy * 100).toFixed(1);
        const row = this.createStatsRow('Accuracy', w, b, true).addClass('stats-accuracy');
        row.find('.stats-box.white').attr('style', `--pct: ${Number(w) || 0}`);
        row.find('.stats-box.black').attr('style', `--pct: ${Number(b) || 0}`);
        return row;
    }

    static createPlayersHeader(whiteName, blackName) {
        // Names come from the PGN (possibly a shared link), so they are escaped
        return $(`<div class="stats-row">
            <div class="stats-label"></div>
            <div class="stats-player">${escapeHtml(whiteName)}</div>
            <div class="stats-icon"></div>
            <div class="stats-player">${escapeHtml(blackName)}</div>
        </div>`);
    }

    /**
     * Creates a statistics row
     * @param {string} label - The row label
     * @param {string} whiteValue - White player value
     * @param {string} blackValue - Black player value
     * @param {boolean} useBoxes - Whether to use boxes for styling
     * @returns {jQuery} The stats row element
     */
    static createStatsRow(label, whiteValue, blackValue, useBoxes = false) {
        const whiteEl = useBoxes 
        ? `<div class="stats-box white">${whiteValue}</div>` 
        : `<div class="stats-count">${whiteValue}</div>`;
    
        const blackEl = useBoxes 
            ? `<div class="stats-box black">${blackValue}</div>` 
            : `<div class="stats-count"></div>`;

        return $(`<div class="stats-row">
            <div class="stats-label">${label}</div>
            ${whiteEl}
            <div class="stats-icon"></div>
            ${blackEl}
        </div>`);
    }

    /** One Advanced Stats row: a rating for each player, a dash when that part had too few moves to rate. */
    static createSkillRow(label, white, black) {
        const v = x => Number.isFinite(x) ? String(x) : '–';
        return $(`<div class="stats-row stats-skill">
            <div class="stats-label">${label}</div>
            <div class="stats-count skill-value">${v(white)}</div>
            <div class="stats-icon"></div>
            <div class="stats-count skill-value">${v(black)}</div>
        </div>`);
    }

    static createPhaseClassificationsRow(label, whiteClassification, blackClassification) {
        const row = $(`<div class="stats-row stats-phase">
            <div class="stats-label">${label}</div>
            <div id="white-icon" class=" stats-count"></div>
            <div class="stats-icon"></div>
            <div id="black-icon" class=" stats-count"></div>
        </div>`);

        let whiteIcon = $(`<p class="stats-label no-padding">-</p>`);
        let blackIcon = $(`<p class="stats-label no-padding">-</p>`);

        if (whiteClassification) whiteIcon = $(`<img src="${whiteClassification?.src || '-'}" alt="White" class="stats-icon">`);
        if (blackClassification) blackIcon = $(`<img src="${blackClassification?.src || '-'}" alt="Black" class="stats-icon">`);

        row.find('#white-icon').append(whiteIcon);
        row.find('#black-icon').append(blackIcon);

        return row;
    }

    /**
     * Creates the moves section with classification counts
     * @param {Object} analysis - The game analysis data
     * @returns {jQuery} The moves section element
     */
    static createMovesSection(analysis) {
        const movesSection = $('<div class="stats-moves"></div>');

        // Every kind of move is listed, in chess.com's order, so each column adds up to the number of moves.
        // Forced moves only appear when there are some.
        const displayedClassifications = [
            Classification.BRILLIANT,
            Classification.GREAT,
            Classification.PERFECT,
            Classification.EXCELLENT,
            Classification.GOOD,
            Classification.THEORY,
            Classification.INACCURACY,
            Classification.MISTAKE,
            Classification.MISS,
            Classification.BLUNDER
        ];
        if ((analysis.white.counts.forced || 0) + (analysis.black.counts.forced || 0) > 0) displayedClassifications.push(Classification.FORCED);
        const LABELS = { perfect: 'Best', theory: 'Book' };

        displayedClassifications.forEach(classif => {
            const whiteCount = analysis.white.counts[classif.type] || 0;
            const blackCount = analysis.black.counts[classif.type] || 0;
            
            const label = LABELS[classif.type] || classif.type.charAt(0).toUpperCase() + classif.type.slice(1);
            const row = $(`<div class="stats-row">
                <div class="stats-label">${label}</div>
                <div class="stats-count ${classif.class}">${whiteCount}</div>
                <div class="stats-icon"></div>
                <div class="stats-count ${classif.class}">${blackCount}</div>
            </div>`);
            
            // Add classification icon if available
            if (classif.cachedImg) {
                row.find('.stats-icon').append(classif.cachedImg.cloneNode(true));
            } else {
                // Manually add the icon
                const icon = $(`<img src="${classif.src}" alt="${classif.type}" class="stats-icon">`);
                row.find('.stats-icon').append(icon);
            }
            
            movesSection.append(row);
        });
        
        return movesSection;
    }

    /**
     * Updates an existing game stats display
     * @param {jQuery|string} container - The container element or selector
     * @param {Object} analysis - The updated game analysis data
     * @param {string} whiteName - White player name
     * @param {string} blackName - Black player name
     */
    static update(container, analysis, whiteName = 'White', blackName = 'Black') {
        this.render(container, analysis, whiteName, blackName);
    }
} 