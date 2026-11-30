/* Bundle entry: exposes the docx library as window.docxLib for the
 * side panel. Built with esbuild (see README). */
import * as docx from 'docx';

window.docxLib = docx;
