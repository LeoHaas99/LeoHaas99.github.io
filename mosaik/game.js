"use strict";

const board = document.querySelector("#board");
const statusLine = document.querySelector("#status");
const undoButton = document.querySelector("#undo");
const newDialog = document.querySelector("#confirm-new");
const palette = ["#edc779", "#abc8b7", "#edb19b", "#b2cbd9", "#d2c2d8", "#d9d3a3"];
const storageKey = "mosaik.v2";
const games = {};
let columns = 7, rows = 8;
let game, clues, anchor = null, gesture = null, focusIndex = 0;
let history = [];

function newPuzzle(previous) {
    const pool = puzzleBank[columns].puzzles.filter(puzzle => puzzle !== previous);
    const puzzle = pool[Math.floor(Math.random() * pool.length)];
    return { puzzle, regions: [] };
}

function save() {
    try {
        localStorage.setItem(storageKey, JSON.stringify({ columns, games }));
    } catch { /* The current session also works without storage. */ }
}

function rectangle(a, b) {
    const ax = a % columns, bx = b % columns;
    const ay = Math.floor(a / columns), by = Math.floor(b / columns);
    return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(ax - bx) + 1, h: Math.abs(ay - by) + 1 };
}

function contains(rect, index) {
    const x = index % columns, y = Math.floor(index / columns);
    return x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
}

function problem(rect, regions) {
    if (regions.some(r => r.x < rect.x + rect.w && rect.x < r.x + r.w && r.y < rect.y + rect.h && rect.y < r.y + r.h)) {
        return "Hier liegt schon ein Rechteck.";
    }
    const inside = clues.filter(clue => contains(rect, clue.index));
    if (inside.length !== 1) return "In jedes Rechteck gehört genau ein Hinweis (Zahl oder ?).";
    if (inside[0].hidden) return "";
    const area = rect.w * rect.h;
    return area === inside[0].area ? "" : `Das sind ${area} Felder. Die Zahl verlangt ${inside[0].area}.`;
}

function message(text = "", error = false) {
    statusLine.textContent = text;
    statusLine.classList.toggle("error", error);
}

function removePreview() {
    board.querySelector(".preview")?.remove();
}

function cancelSelection() {
    anchor = null;
    gesture = null;
    removePreview();
}

function overlay(rect, preview = false) {
    const box = document.createElement("div");
    box.className = preview ? "region preview" : "region";
    box.setAttribute("aria-hidden", "true");
    for (const [key, value] of Object.entries(rect)) box.style.setProperty("--" + key, value);
    if (!preview) {
        const index = clues.findIndex(clue => contains(rect, clue.index));
        box.style.setProperty("--fill", palette[index % palette.length]);
    }
    board.append(box);
}

function preview(from, to) {
    removePreview();
    overlay(rectangle(from, to), true);
}

function drawRegions() {
    for (const element of board.querySelectorAll(".region")) element.remove();
    for (const region of game.regions) overlay(region);
    const covered = game.regions.reduce((sum, r) => sum + r.w * r.h, 0);
    const full = covered === columns * rows;
    const solved = full && clues.every(clue => game.regions.some(r => contains(r, clue.index) && r.w * r.h === clue.area));
    for (const clue of clues) {
        board.children[clue.index].firstChild.textContent = clue.hidden && !solved ? "?" : clue.area;
    }
    board.querySelectorAll(".cell").forEach((cell, index) => {
        const label = [`Zeile ${Math.floor(index / columns) + 1}`, `Spalte ${index % columns + 1}`];
        if (cell.textContent) label.push(cell.textContent === "?" ? "Verdeckte Zahl" : `Zahl ${cell.textContent}`);
        if (game.regions.some(region => contains(region, index))) label.push("belegt");
        cell.setAttribute("aria-label", label.join(", "));
    });
    document.querySelector("#covered").textContent = covered;
    document.querySelector("#meter").value = covered;
    undoButton.disabled = history.length === 0;
    board.classList.toggle("solved", solved);
    if (solved) message("Geschafft! Dein Mosaik ist vollständig.");
    else if (full) message("Prüfe die Flächen der Rechtecke mit Fragezeichen.", true);
}

function changeRegions(next) {
    history.push(game.regions);
    game.regions = next;
    cancelSelection();
    message();
    drawRegions();
    save();
}

function place(from, to) {
    const rect = rectangle(from, to);
    const error = problem(rect, game.regions);
    if (error) {
        cancelSelection();
        message(error, true);
    } else {
        changeRegions([...game.regions, rect]);
    }
}

function choose(index) {
    if (anchor !== null) {
        place(anchor, index);
        return;
    }
    const region = game.regions.find(r => contains(r, index));
    if (region) {
        changeRegions(game.regions.filter(r => r !== region));
    } else {
        anchor = index;
        preview(index, index);
        message("Wähle die zweite Ecke.");
    }
}

function openLevel(nextColumns) {
    cancelSelection();
    columns = nextColumns;
    const level = puzzleBank[columns];
    rows = level.rows;
    if (!level.puzzles.includes(games[columns]?.puzzle)) games[columns] = newPuzzle();
    game = games[columns];
    clues = [];
    for (const [index, symbol] of Array.from(game.puzzle).entries()) {
        if (symbol === ".") continue;
        const hidden = /[A-Z]/.test(symbol);
        const area = hidden ? symbol.charCodeAt(0) - 64 : parseInt(symbol, 36);
        clues.push({ index, area, hidden });
    }
    const valid = [];
    for (const r of Array.isArray(game.regions) ? game.regions : []) {
        if (r && [r.x, r.y, r.w, r.h].every(Number.isInteger) && r.x >= 0 && r.y >= 0 &&
            r.w > 0 && r.h > 0 && r.x + r.w <= columns && r.y + r.h <= rows && !problem(r, valid)) valid.push(r);
    }
    game.regions = valid;
    history = [];
    focusIndex = 0;
    board.replaceChildren();
    board.style.setProperty("--columns", columns);
    board.style.setProperty("--rows", rows);
    for (let index = 0; index < columns * rows; index++) {
        const cell = document.createElement("button");
        cell.className = "cell";
        cell.dataset.index = index;
        cell.tabIndex = index === 0 ? 0 : -1;
        cell.classList.toggle("edge-right", index % columns === columns - 1);
        cell.classList.toggle("edge-bottom", index >= columns * (rows - 1));
        if (game.puzzle[index] !== ".") cell.append(document.createElement("span"));
        board.append(cell);
    }
    for (const button of document.querySelectorAll("[data-columns]")) {
        button.setAttribute("aria-pressed", Number(button.dataset.columns) === columns);
    }
    document.querySelector("#dimensions").textContent = `${columns} × ${rows}`;
    document.querySelector("#total").textContent = columns * rows;
    document.querySelector("#meter").max = columns * rows;
    message();
    drawRegions();
    save();
}

function focusCell(index) {
    board.children[focusIndex].tabIndex = -1;
    focusIndex = index;
    board.children[index].tabIndex = 0;
    board.children[index].focus({ preventScroll: true });
}

function cellAt(event) {
    const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest(".cell");
    return cell && board.contains(cell) ? Number(cell.dataset.index) : null;
}

board.addEventListener("pointerdown", event => {
    const cell = event.target.closest(".cell");
    if (!cell || gesture || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    const index = Number(cell.dataset.index);
    focusCell(index);
    gesture = { id: event.pointerId, start: index };
    preview(anchor ?? index, index);
});

document.addEventListener("pointermove", event => {
    if (gesture ? gesture.id !== event.pointerId : anchor === null) return;
    const index = cellAt(event);
    if (index !== null) preview(anchor ?? gesture.start, index);
});

document.addEventListener("pointerup", event => {
    if (gesture?.id !== event.pointerId) return;
    const start = gesture.start, end = cellAt(event);
    gesture = null;
    removePreview();
    if (end === null) { cancelSelection(); message(); }
    else if (start === end) choose(end);
    else place(anchor ?? start, end);
});

document.addEventListener("pointercancel", event => {
    if (gesture?.id === event.pointerId) { cancelSelection(); message(); }
});
window.addEventListener("blur", () => {
    if (gesture) { cancelSelection(); message(); }
});

board.addEventListener("click", event => {
    const cell = event.target.closest(".cell");
    if (event.detail === 0 && cell) choose(Number(cell.dataset.index));
});

board.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (!event.repeat) choose(focusIndex);
        return;
    }
    if (event.key === "Escape") { cancelSelection(); message(); return; }
    const x = focusIndex % columns, y = Math.floor(focusIndex / columns);
    const offsets = { ArrowLeft: x > 0 ? -1 : 0, ArrowRight: x < columns - 1 ? 1 : 0,
        ArrowUp: y > 0 ? -columns : 0, ArrowDown: y < rows - 1 ? columns : 0 };
    if (!Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    focusCell(focusIndex + offsets[event.key]);
    if (anchor !== null) preview(anchor, focusIndex);
});

document.querySelector(".levels").addEventListener("click", event => {
    const button = event.target.closest("[data-columns]");
    if (button && Number(button.dataset.columns) !== columns) openLevel(Number(button.dataset.columns));
});
undoButton.addEventListener("click", () => {
    if (!history.length) return;
    game.regions = history.pop();
    cancelSelection();
    message("Zug zurückgenommen.");
    drawRegions();
    save();
});
function replacePuzzle() {
    games[columns] = newPuzzle(game.puzzle);
    openLevel(columns);
}
document.querySelector("#new-game").addEventListener("click", () => {
    if (game.regions.length && !board.classList.contains("solved")) {
        newDialog.returnValue = "";
        newDialog.showModal();
    } else replacePuzzle();
});
newDialog.addEventListener("close", () => {
    if (newDialog.returnValue === "new") replacePuzzle();
});

try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    for (const n of Object.keys(puzzleBank)) if (saved?.games?.[n]) games[n] = saved.games[n];
    if (Number.isInteger(saved?.columns) && puzzleBank[saved.columns]) columns = saved.columns;
    if (!saved) {
        const oldSize = JSON.parse(localStorage.getItem("mosaik.v1"))?.size;
        columns = ({ 5: 7, 7: 9, 9: 12 })[oldSize] ?? columns;
    }
} catch { /* Start a fresh puzzle when storage is unavailable. */ }
openLevel(columns);
