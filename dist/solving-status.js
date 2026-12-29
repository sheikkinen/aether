// The solving indicator (B-35): while a solve runs, the studio's status bar and the render page's status line say so
// and when it started; when it ends, how long it took. A solve blocks the page, so the text is painted first.
const two = number => String(number).padStart(2, '0');

/** A clock time as HH:MM:SS, the page's own time zone. */
export const clockTime = date => `${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;

/** The words while a solve runs. */
export const solvingWords = (started, what = 'Solving') => `${what}… started at ${clockTime(started)}`;

/** The words once it is done: how long it took and when it started. */
export const solvedWords = (started, ended = new Date(), verb = 'solved') => `${verb} in ${Math.max(0, Math.round((ended - started) / 1000))} s (started ${clockTime(started)})`;

/** Wait until the browser has painted what was just written (two frames). */
export const painted = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
