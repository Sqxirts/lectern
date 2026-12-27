import { Notice } from "obsidian";

/** Long enough to notice a slip, short enough not to pile up. */
const UNDO_MS = 8000;

/** A notice with an Undo button. `undo` runs at most once. */
export function showUndoNotice(message: string, undo: () => void): void {
	const content = createFragment();
	content.createSpan({ text: message });
	const button = content.createEl("button", { cls: "lectern-undo", text: "Undo" });
	const notice = new Notice(content, UNDO_MS);
	button.addEventListener("click", () => {
		notice.hide();
		undo();
	}, { once: true });
}
