// Where a game starts. Most games start from the normal position; a PGN with a [FEN] tag starts from a set-up one,
// where Black may move first and the numbering may begin at any move. So the move number and the side to move are
// always read from the position, never from "even ply = White".

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const isNormalStart = fen => !fen || fen === START_FEN;

/** The number and side of the move about to be played in this position: { number, white }. */
export function moveAt(fen) {
    const f = String(fen).split(' ');
    return { number: Number(f[5]) || 1, white: f[1] !== 'b' };
}
