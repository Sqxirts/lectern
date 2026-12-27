import type { App, TFile } from "obsidian";

/**
 * Saving an export as a note next to its source file.
 *
 * Re-exporting overwrites the earlier export, so the note stays current, but
 * only a note this plugin wrote and nobody has touched since. The tag says who
 * wrote it; the `lectern_hash` property says whether it still reads the way it
 * was written. Anything else keeps its text, and the new export gets a number.
 */

export const EXPORT_TAG = "lectern-export";

const HASH_LINE = /^lectern_hash: "([0-9a-f]+)"\n/m;

export function exportNoteContent(sourcePath: string, title: string, markdown: string): string {
	const text = [
		"---",
		`source: ${JSON.stringify(sourcePath)}`,
		"tags:",
		`  - ${EXPORT_TAG}`,
		"---",
		"",
		`# ${title}`,
		"",
		markdown.trim(),
		"",
	].join("\n");
	return text.replace("---\n", `---\nlectern_hash: "${fingerprint(text)}"\n`);
}

/** cyrb53: a small non-cryptographic hash. It only has to notice edits. */
function fingerprint(text: string): string {
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;
	for (let i = 0; i < text.length; i++) {
		const ch = text.charCodeAt(i);
		h1 = Math.imul(h1 ^ ch, 2654435761);
		h2 = Math.imul(h2 ^ ch, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

/** Whether this text is an export note written by Lectern, going by its frontmatter alone. */
export function isLecternExport(text: string): boolean {
	if (!text.startsWith("---")) return false;
	const end = text.indexOf("\n---", 3);
	return end > 0 && new RegExp(`^\\s*-\\s*${EXPORT_TAG}\\s*$`, "m").test(text.slice(0, end));
}

/**
 * Whether an export still reads exactly as Lectern wrote it, so replacing it
 * loses nothing. Exports from before the hash existed can't prove that, so they
 * count as edited. Line endings are ignored: sync tools and git rewrite them.
 */
export function isUntouchedExport(text: string): boolean {
	const lf = text.replace(/\r\n/g, "\n");
	if (!isLecternExport(lf)) return false;
	const front = lf.slice(0, lf.indexOf("\n---", 3) + 1);
	const hash = HASH_LINE.exec(front)?.[1];
	return hash !== undefined && hash === fingerprint(lf.replace(HASH_LINE, ""));
}

/** `Deck.pptx` in `Notes/` becomes `Notes/Deck (export).md`, then `... (export 2).md`. */
export function exportNotePath(source: TFile, attempt: number): string {
	const folder = source.parent && source.parent.path !== "/" ? `${source.parent.path}/` : "";
	const suffix = attempt <= 1 ? "(export)" : `(export ${attempt})`;
	return `${folder}${source.basename} ${suffix}.md`;
}

export interface SavedExport {
	note: TFile;
	/** An earlier export that was left alone because it had been edited. */
	kept: TFile | null;
}

/** Create or refresh the export note. */
export async function saveExport(app: App, source: TFile, markdown: string): Promise<SavedExport> {
	const content = exportNoteContent(source.path, source.basename, markdown);
	let kept: TFile | null = null;

	for (let attempt = 1; attempt < 100; attempt++) {
		const path = exportNotePath(source, attempt);
		const existing = app.vault.getFileByPath(path);
		if (!existing) return { note: await app.vault.create(path, content), kept };

		// Check and write in one step, so an edit saved in between isn't lost.
		let replaced = false;
		let exported = false;
		await app.vault.process(existing, (current) => {
			exported = isLecternExport(current);
			replaced = isUntouchedExport(current);
			return replaced ? content : current;
		});
		if (replaced) return { note: existing, kept };
		if (exported) kept ??= existing;
	}
	throw new Error(`Too many notes named like "${source.basename} (export)" already exist.`);
}
