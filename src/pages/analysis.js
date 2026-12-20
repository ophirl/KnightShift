import { GameLoader } from '../components/games/GameLoader.js';
import { ChessUI } from '../components/ChessUI.js';
import { GameGraph } from '../components/report/GameGraph.js';
import { Coach } from '../assistant/Coach.js';
import { PhoneLayout } from '../components/board/PhoneLayout.js';
import { RoosterClub } from '../components/board/RoosterClub.js';
import { GameReview } from '../components/board/GameReview.js';

async function loadPlayerData(white, black) {
    if (!white || !black) return;
    if (!white.name || !black.name) return;

    $("#white-name").text(white.name);
    $("#black-name").text(black.name);

    if (!white.elo || !black.elo) return;

    $("#white-rating").text(white.elo);
    $("#black-rating").text(black.elo);

    if (!white.avatar || !black.avatar) return;

    const whiteAvatar = await white.avatar;
    const blackAvatar = await black.avatar;

    $('#white-profile').attr('src', whiteAvatar);
    $('#black-profile').attr('src', blackAvatar);
}

// Always check for a newer copy of the site files (see sw.js), so no private tab is needed after updates
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// Open at the top of the page, not where the last visit was scrolled to (that hid the board's top rows)
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

// The header is fixed, so the page leaves room for it. Its height changes with the phone's text
// size and the engine line, so measure it instead of guessing; the CSS reads --header-h.
function trackHeaderHeight() {
    const header = document.querySelector('.header');
    if (!header) return;
    const set = () => document.documentElement.style.setProperty('--header-h', `${Math.ceil(header.getBoundingClientRect().height)}px`);
    set();
    if ('ResizeObserver' in window) new ResizeObserver(set).observe(header);
    window.addEventListener('resize', set);
}

// When a game cannot be read or analysed, say so instead of showing "Analyzing" forever.
function showLoadError(err) {
    console.error(err);
    const msg = String((err && err.message) || err || 'unknown error').slice(0, 200);
    const box = $('.analysis-overlay .analysis-content');
    box.find('h2').text('This game could not be analysed');
    box.find('p').first().text(`${msg}. Check the game (PGN) and load it again.`);
    box.find('.analysis-progress, .fun-fact, .progress-percentage').hide();
    $('.analysis-overlay').addClass('active');
}

function showLoadingGame() {
    const box = $('.analysis-overlay .analysis-content');
    box.find('h2').text('Loading game');
    box.find('p').first().text('Fetching your game...');
    box.find('.analysis-progress, .fun-fact, .progress-percentage').hide();
    $('.analysis-overlay').addClass('active');
}

function resetLoadError() {
    const box = $('.analysis-overlay .analysis-content');
    box.find('h2').text('Analyzing Game');
    box.find('p').first().text('Stockfish is analyzing your game...');
    box.find('.analysis-progress, .fun-fact, .progress-percentage').show();
    box.find('.progress-percentage').text('');
}

// Initialize the application when the document is ready
$(document).ready(async () => {
    const chessUI = new ChessUI();
    chessUI.coach = new Coach(chessUI);
    trackHeaderHeight();
    window.scrollTo(0, 0);
    let game;
    let openedEmpty = false;
    
    // Check if there's a PGN parameter in the URL
    const urlParams = new URLSearchParams(window.location.search);
    const pgnParam = urlParams.get('pgn');
    
    // Only a link that carries a game gets the loading screen; a plain visit opens straight away
    if (pgnParam || (urlParams.get('user') && urlParams.get('id'))) showLoadingGame();

    if (pgnParam) {
        // Load game from PGN parameter
        game = GameLoader.loadGameFromPGN(pgnParam);
    } else {
        // Load game from URL (Chess.com or Lichess)
        game = await GameLoader.loadGameFromURL();
        if (!game) {
            game = GameLoader.loadEmptyGame();
            openedEmpty = true;
        }
    }

    // Debug handle only on request (?debug=1), so page scripts cannot reach app internals by default
    if (urlParams.get('debug') === '1') window.centichessApp = chessUI;
    resetLoadError();
    const loaded = chessUI.load(game);
    loaded.catch(showLoadError);
    loadPlayerData(game.white, game.black);

    // ?cmd=show%2024 runs viewer commands once the game has been analysed
    const cmdParam = urlParams.get('cmd');
    if (cmdParam) {
        loaded.then(() => chessUI.commands.run(cmdParam)).catch(console.error);
    }

    // Listen for PGN game loading events
    window.addEventListener('loadPGNGame', (event) => {
        const gameData = event.detail;

        //GameLoader.matchGameURL()

        resetLoadError();
        // A game loaded from the list or the PGN box opens on the board, like a game link does
        $('.tab-button[data-tab="coach"]').trigger('click');
        chessUI.load(gameData).catch(showLoadError);
        loadPlayerData(gameData.white, gameData.black);
    });

    // Tab switching
    $('.tab-button').on('click', function () {
        $('.tab-button').removeClass('active');
        $('.tab-panel').removeClass('active');
        $(this).addClass('active');

        const tabName = $(this).data('tab');
        $('#' + tabName + '-tab').addClass('active');
        // Phones: Coach shows the full board, the other tabs pull their panel up under a thumbnail.
        // Start each tab at the top, so what the tab shows is on screen at once.
        PhoneLayout.setTab(tabName);
        if (window.matchMedia('(max-width: 655px)').matches) window.scrollTo({ top: 0 });

        GameGraph.render();
    });

    RoosterClub.init();
    PhoneLayout.init();
    // Phones: Chess.com-style Game Review screens (top bar, summary, fixed review); wider screens keep the tabs
    GameReview.init(chessUI);

    // A plain visit (no game in the link) opens on the Games tab; a link with a game opens on the Coach
    if (openedEmpty) $('.tab-button[data-tab="games"]').trigger('click');

    // Navigation toggle
    const toggleElement = (elem) => elem.classList.toggle("active");
    const navToggleBtn = document.querySelector("[data-nav-toggle-btn]");
    const navbar = document.querySelector("[data-navbar]");
    const overlay = document.querySelector("[data-overlay]");

    const toggleNav = () => {
        toggleElement(navToggleBtn);
        toggleElement(navbar);
        toggleElement(document.body);
        overlay.classList.toggle("active");
    };

    navToggleBtn.addEventListener("click", toggleNav);
    overlay.addEventListener("click", toggleNav);
});

