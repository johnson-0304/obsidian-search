import { test } from "node:test";
import assert from "node:assert/strict";
import { type Entry, matchRanges, parseQuery, search } from "./search.ts";

function note(path: string, content: string, mtime = 0): Entry {
  const isNote = path.endsWith(".md");
  const name = path.slice(path.lastIndexOf("/") + 1);
  return {
    path,
    isFolder: false,
    lowerPath: (isNote ? path.slice(0, -3) : path).toLowerCase(),
    lowerName: (isNote ? name.slice(0, -3) : name).toLowerCase(),
    content,
    lower: content.toLowerCase(),
    mtime,
  };
}

const entries = [
  note("Inbox/Random.md", "nothing here"),
  note("Orders/Invoice.md", "ref xxxx10002xxxx done"),
  note("Projects/10002 kickoff.md", "agenda"),
  note("Archive/2024/notes.md", "项目客户会议记录"),
  note("Attachments/scan-10002.pdf", ""),
];

const paths = (query: string) => search(entries, parseQuery(query), 50).hits.map((h) => h.entry.path);

test("in-word substring in body is found", () => {
  assert.ok(paths("10002").includes("Orders/Invoice.md"));
});

test("file name, folder path and body hits share one list, name first", () => {
  assert.deepEqual(paths("10002"), ["Projects/10002 kickoff.md", "Attachments/scan-10002.pdf", "Orders/Invoice.md"]);
  assert.deepEqual(paths("archive/2024"), ["Archive/2024/notes.md"]);
});

test("CJK substring needs no tokenizer", () => {
  assert.deepEqual(paths("客户会议"), ["Archive/2024/notes.md"]);
});

test("terms are ANDed across path and body; quotes keep a phrase", () => {
  assert.deepEqual(paths("orders 10002"), ["Orders/Invoice.md"]);
  assert.deepEqual(parseQuery('foo "a b"'), ["foo", "a b"]);
  assert.deepEqual(paths('"xxxx10002xxxx done"'), ["Orders/Invoice.md"]);
});

const folder: Entry = { ...note("aaa/abc", ""), isFolder: true };
const nestedNote = note("aaa/abc/ddd/note.md", "xxx10002xxx", 1);

test("a folder name ranks above the same term in a newer note's path", () => {
  const { hits } = search([nestedNote, folder], parseQuery("abc"), 50);
  assert.deepEqual(hits.map((hit) => hit.entry.path), ["aaa/abc", "aaa/abc/ddd/note.md"]);
});

test("a folder path and an in-word body substring match the same nested note", () => {
  const { hits } = search([folder, nestedNote, ...entries], parseQuery("abc 10002"), 50);
  assert.deepEqual(hits.map((hit) => hit.entry.path), ["aaa/abc/ddd/note.md"]);
});

test("query 'md' does not match every note through the extension", () => {
  assert.deepEqual(paths("md"), []);
});

test("matchRanges merges overlaps", () => {
  assert.deepEqual(matchRanges("aaa10002bbb", ["1000", "0002"], 10), [[3, 8]]);
});
