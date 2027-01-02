/*
@author: Mohammad Al-Jarrah

Write the still pictures of a note: one SVG file next to the page for every figure in its figures.js, in the starting state
of the figure. The page shows these pictures when JavaScript is off. Run the script again after a change to the figures, to
their data, or to the colors of the site.

The drawing functions are the ones that the page uses (assets/js/notes.js and figures.js). A picture loaded with <img> cannot
see the page around it, so its colors and the rules of assets/theme/note-figures.css are written into the file.

Run from the repository root, with the runner that comes with Quarto:
    quarto run scripts/notes_stills.ts notes/triangular-transport
*/

const WIDTH = 640;                                      // width of the text column, in pixels
const folder = (Deno.args[0] ?? "").replace(/\/+$/, "");   // folder of the note
if (!folder) {
  console.error("usage: quarto run scripts/notes_stills.ts notes/<name>");
  Deno.exit(1);
}

// --- Drawing functions ---

// The scripts of the page are plain scripts that share one global object, so they are run here in the same way.
for (const file of ["assets/js/notes.js", `${folder}/data.js`, `${folder}/figures.js`]) {
  let code = "";
  try {
    code = Deno.readTextFileSync(file);
  } catch (error) {
    if (!file.endsWith("data.js")) throw error;         // data.js is optional
  }
  (0, eval)(code);
}
// deno-lint-ignore no-explicit-any
const page = globalThis as any;
// deno-lint-ignore no-explicit-any
page.NoteFigures.forEach((describe: any) => describe(page.nf));

// --- Colors and rules ---

// Color variables of one theme (light or dark), read from its SCSS file, as CSS declarations.
function colors(theme: string): string {
  const scss = Deno.readTextFileSync(`assets/theme/${theme}.scss`);
  const single = [...scss.matchAll(/^\$ms-(bg|band|ink|mut|rule|acc|prior|like):\s*([^;]+);/gm)].map((m) => `--ms-${m[1]}:${m[2].trim()}`);
  const particles = /\$ms-particles:\s*\(([^)]*)\)/.exec(scss)![1].split(",").map((c, k) => `--ms-p${k}:${c.trim()}`);
  return `:root{${single.concat(particles).join(";")}}`;
}

const rules = Deno.readTextFileSync("assets/theme/note-figures.css")
  .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s*\n\s*/g, "");   // without comments and line breaks
const style = `<style>${colors("light")}@media (prefers-color-scheme:dark){${colors("dark")}}${rules}</style>`;

// --- Pictures ---

for (const name of page.nf.names()) {
  const picture = page.nf.still(name, WIDTH).replace(/^<svg[^>]*>/, (tag: string) => tag + style);
  if (/NaN|undefined|Infinity/.test(picture)) throw new Error(`bad number in the figure "${name}"`);
  Deno.writeTextFileSync(`${folder}/${name}.svg`, picture + "\n");
  console.log(`${folder}/${name}.svg`, `${Math.round(picture.length / 1024)} kB`);
}
