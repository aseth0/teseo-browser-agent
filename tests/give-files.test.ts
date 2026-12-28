// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { accepts, fileInputFor, howFor } from '../src/content/give-files';
import { freeName } from '../src/session-files/store';
import { sizeText } from '../src/session-files/kept';
import { textTypeOf } from '../src/tools/browser/attach-file';
import { shotNote } from '../src/tools/browser/read-tools';

const page = (html: string) => {
  document.body.innerHTML = html;
  return (sel: string) => document.querySelector(sel)!;
};

describe('giving files to a page', () => {
  it('finds the file input an element stands for: itself, its label, its upload button', () => {
    const $ = page(`
      <input id=a type=file>
      <label id=l for=b>Choose</label><input id=b type=file>
      <div><button id=up>Upload</button><input id=c type=file hidden></div>
      <form><div><button id=two>Upload</button></div><input type=file><input type=file></form>
      <textarea id=t></textarea><div id=ce contenteditable>x</div><div id=zone>drop</div>`);
    expect(fileInputFor($('#a'))?.id).toBe('a');
    expect(fileInputFor($('#l'))?.id).toBe('b');
    expect(fileInputFor($('#up'))?.id).toBe('c');
    expect(fileInputFor($('#two'))).toBeUndefined(); // two inputs: not a guess
    expect(howFor($('#up'))).toBe('input');
    expect(howFor($('#t'))).toBe('paste');
    expect(howFor($('#zone'))).toBe('drop'); // a drop zone beside an input is not its button
    expect(fileInputFor($('#zone'))).toBeUndefined();
  });

  it("checks an input's accept list as a choice would", () => {
    expect(accepts('', 'a.pdf', 'application/pdf')).toBe(true);
    expect(accepts('image/*', 'a.png', 'image/png')).toBe(true);
    expect(accepts('image/*', 'a.pdf', 'application/pdf')).toBe(false);
    expect(accepts('.pdf, .docx', 'Report.PDF', '')).toBe(true);
    expect(accepts('application/pdf', 'a.pdf', 'application/pdf')).toBe(true);
  });

  it('keeps each file of a conversation under a name of its own', () => {
    expect(freeName('photo.png', [])).toBe('photo.png');
    expect(freeName('photo.png', ['photo.png', 'photo (2).png'])).toBe('photo (3).png');
    expect(freeName('notes', ['notes'])).toBe('notes (2)');
    expect(freeName('a/b.txt', [])).toBe('a_b.txt');
    expect(freeName('  ', [])).toBe('file');
  });

  it('says sizes and the type of a text file by its extension', () => {
    expect(sizeText(25)).toBe('25 B');
    expect(sizeText(1536)).toBe('1.5 KB');
    expect(sizeText(30 * 1024 * 1024)).toBe('30 MB');
    expect(textTypeOf('data.CSV')).toBe('text/csv');
    expect(textTypeOf('notes')).toBe('text/plain');
  });

  it("tells the model the name a screenshot it took is kept under, after the masking note", () => {
    expect(shotNote(0, undefined)).toBeUndefined();
    expect(shotNote(0, 'Kept as "screenshot.jpg".')).toBe('Kept as "screenshot.jpg".');
    expect(shotNote(2, 'Kept.')).toMatch(/2.*Kept\.$/s);
  });
});
