import { describe, expect, it } from "vitest";
import { gutenbergText, libretextsText, wikisourceText } from "./library-html.js";

/** Como el HTML de Project Gutenberg (pg57063-images.html), recortado. */
const GUTENBERG = `<!DOCTYPE html><html><head><title>Stories</title><style>p { margin: 0 }</style></head><body>
<section class="pg-boilerplate pgheader" id="pg-header" lang="en">
<h2 id="pg-header-heading">The Project Gutenberg eBook of <span>Stories of Symphonic Music</span></h2>
<div>This eBook is for the use of anyone anywhere in the United States.</div>
<div id="pg-start-separator"><span>*** START OF THE PROJECT GUTENBERG EBOOK STORIES OF SYMPHONIC MUSIC ***</span></div>
</section>
<h1>STORIES OF<br>SYMPHONIC MUSIC</h1>
<p class="p4 center"><em>CONTENTS</em></p>
<div class="center"><table class="toc"><tbody><tr><td class="tdl">BEETHOVEN</td><td class="rightnp"><a href="#Page_1">1</a></td></tr></tbody></table></div>
<div class="chapter">
<h2 class="nobreak">BEETHOVEN</h2>
<h3>SYMPHONY IN C MINOR, NO. 5</h3>
<p><span class="pagenum"><a id="Page_1">[1]</a></span>The Fifth Symphony<a id="FNanchor_1_1"></a><a class="fnanchor pginternal" href="#Footnote_1_1">[1]</a>
opens with   four notes &amp; a pause.</p>
<div class="figcenter"><img src="images/i_001.jpg" alt="Beethoven"><p class="caption">PORTRAIT OF BEETHOVEN</p></div>
<blockquote><div><p class="small3">[A quotation from the score.]</p></div></blockquote>
<div class="small2"><div class="indentb">"A line of a poem,</div></div>
<p>It was first played in <em>Vienna</em>.</p>
</div>
<div class="footnotes"><p class="p2 center">FOOTNOTES:</p>
<div class="footnote"><p><a id="Footnote_1_1"></a><a href="#FNanchor_1_1" class="pginternal"><span class="label">[1]</span></a> A footnote.</p></div></div>
<footer class="pg-boilerplate pgheader" id="pg-footer" lang="en">
<div id="pg-end-separator"><span>*** END OF THE PROJECT GUTENBERG EBOOK STORIES OF SYMPHONIC MUSIC ***</span></div>
<div>If you enjoyed this eBook, please consider making a donation to Project Gutenberg.</div>
</footer>
</body></html>`;

/** Como una sección del manual en LibreTexts («5.4: Music of Wolfgang Amadeus Mozart»), recortada. */
const LIBRETEXTS = `<!DOCTYPE html><html><body>
<header><p>LibreTexts menu</p></header>
<div class="mt-content-container">
<p class="lt-human-54345">Wolfgang Amadeus Mozart (b. 1756-91) was born in Salzburg, Austria.</p>
<figure><img alt="Screen Shot.png" src="https://human.libretexts.org/@api/deki/files/33756/x.png" />
<figcaption><span>Figure \\(\\PageIndex{1}\\): Wolfgang Amadeus Mozart by </span>Barbara Krafft. Source: Wikimedia</figcaption>
</figure>
<p class="lt-human-54345">The opera was a hit in Prague.<sup>2</sup></p>
<p class="lt-human-54345">footnote: 2 Crowest, "An Estimate of Mozart," The Eclectic Magazine.</p>
<p class="lt-human-54345">Focus Composition:</p>
<p class="lt-human-54345">Mozart, Symphony No. 41 in C Major, K. 551 (1788)</p>
<p class="lt-human-54345">You can also find an animated listening guide at:</p>
<p class="lt-human-54345"><a href="https://www.youtube.com/watch?v=YgUf2eMdi28" class="external">https://www.youtube.com/watch?v=YgUf2eMdi28</a> .</p>
<table class="mt-responsive-table"><tbody><tr><td class="mt-noheading">
<p class="lt-human-54345"><strong>Listening Guide </strong></p>
<p class="lt-human-54345">For audio, go to:</p>
<p class="lt-human-54345"><a href="https://www.youtube.com/watch?v=zK5295yEQMQ" class="external">www.youtube.com/watch?v=zK5295yEQMQ</a> The Chamber Orchestra of Europe, conducted by Nikolaus Harnoncourt</p>
</td></tr>
<tr><td class="mt-noheading"><strong>Composer: </strong>Wolfgang Amadeus Mozart</td></tr>
<tr><td class="mt-noheading"><strong>Composition: </strong>Symphony No. 41 in C Major, K. 551</td></tr>
<tr><td class="mt-noheading"><p><strong>Form: </strong>sonata form</p></td></tr>
<tr><td class="mt-noheading"><p><strong>What we want you to remember about this composition:</strong></p><ul><li>It opens with a grand triplet motive.</li></ul></td></tr>
</tbody></table>
<table class="mt-responsive-table"><tbody>
<tr><td class="mt-noheading">Table \\(\\PageIndex{1}\\): Double Exposition Form</td></tr>
<tr><td>Ritornello</td><td>Solo Section</td></tr>
</tbody></table>
<table class="mt-responsive-table"><tbody>
<tr><td><strong>Timing</strong></td><td><strong>Performing Forces, Melody, and Texture</strong></td><td><strong>Text and Form</strong></td></tr>
<tr><td>0:00</td><td>Full orchestra plays the opening triplet motive.</td><td>EXPOSITION: Opening</td></tr>
<tr><td>1:25</td><td>Soprano sings over soft strings.</td><td>Deh vieni alla finestra, o mio tesoro</td></tr>
</tbody></table>
<table class="mt-responsive-table"><tbody>
<tr><td>Sonata</td><td>[Orchestral] EXPOSITION</td><td>DEVELOPMENT</td></tr>
</tbody></table>
<table class="mt-responsive-table"><tbody>
<tr><td colspan="3"><strong>I: Allegro Vivace</strong></td></tr>
<tr><td colspan="3">Time index follows the performance linked below:</td></tr>
<tr><td><strong>Timing</strong></td><td><strong>Performing Forces, Melody, and Texture</strong></td><td><strong>Text and Form</strong></td></tr>
<tr><td rowspan="2">10:35</td><td>The pianist improvises (starting at 12:17) before the orchestra returns.</td><td rowspan="2">Recapitulation: Cadenza</td></tr>
<tr><td>The final phrase of the ritornello.</td></tr>
</tbody></table>
<table class="mt-responsive-table"><tbody>
<tr><td>12:30</td><td>See https://example.org/a/b and ni/deh-vieni-alla-finestra/ in 6/8 meter.</td><td>Ritornello concludes</td></tr>
</tbody></table>
<p class="lt-human-54345">It is impossible to know how many more symphonies Mozart would have written.</p>
</div>
<div class="autoattribution"><p>This page titled 5.4 is shared under a CC BY-SA 4.0 license.</p></div>
</body></html>`;

/** Como el HTML de la API de Wikisource (action=parse) de un artículo del Grove, recortado. */
const page = (n: number, quality: number) =>
  `<span><span class="pagenum ws-pagenum" id="${n}" data-page-number="${n}" data-page-quality="${quality}"><span class="pagenum-inner ws-noexport">&#8203;</span></span></span>`;
const wikisource = (quality = 3) => `<div class="mw-content-ltr mw-parser-output" lang="en">
<div class="ws-header wst-header ws-noexport"><div class="header-section-text">Haydn, Michael <span class="contributor-text">by Carl Ferdinand Pohl</span></div></div>
<p><br /></p>
<div class="prp-pages-output" lang="en">
<p><style>.mw-parser-output .x{}</style>${page(700, 3)}HAYDN, <span class="smallcaps">Johann Michael</span>, born at Rohrau, Sept. 14, 1737; as soon as&#32;${page(701, quality)}Joseph's voice began to change Michael took all the principal parts. He copied<sup id="cite_ref-1" class="reference"><a href="#cite_note-1">[1]</a></sup> Fux entire.</p>
<p>In 1757 he was Capellmeister at Grosswardein.</p>
<table><tr><td>Mass in D</td><td>1754</td></tr></table>
<div class="wst-right"><p>[ C. F. P. ]</p></div>
<div class="reflist"><ol class="references"><li id="cite_note-1"><span class="reference-text">A footnote.</span></li></ol></div>
</div>
</div>`;

describe("limpieza del HTML de los libros y el manual", () => {
  describe("Wikisource", () => {
    it("guarda el texto del artículo, sin cabecera, números de página, notas ni tablas", () => {
      expect(wikisourceText(wikisource())).toBe(
        [
          "HAYDN, Johann Michael, born at Rohrau, Sept. 14, 1737; as soon as Joseph's voice began to change Michael took all the principal parts. He copied Fux entire.",
          "In 1757 he was Capellmeister at Grosswardein.",
          "[ C. F. P. ]",
        ].join("\n\n"),
      );
    });

    it("un artículo de un solo párrafo, con el texto suelto y sin <p>, también se guarda", () => {
      // Como «Albinoni, Tomasso»: Wikisource no envuelve en <p> el único párrafo del artículo.
      const html = `<div class="mw-parser-output"><div class="prp-pages-output" lang="en">
<style>.x{}</style>${page(50, 3)}ALBINONI, <span class="smallcaps">Tomasso</span>, dramatic composer.
Born at Venice. <style>.y{}</style><div class="wst-right">
<p>[ <a href="/wiki/Author:Edward_H._Donkin">E. H. D.</a> ]</p>
</div>&#32;
</div></div>`;
      expect(wikisourceText(html)).toBe(
        "ALBINONI, Tomasso, dramatic composer. Born at Venice.\n\n[ E. H. D. ]",
      );
    });

    it("un artículo con alguna página sin corregir no entra", () => {
      expect(() => wikisourceText(wikisource(1))).toThrow("sin corregir");
    });

    it("sin el texto del libro escaneado, no devuelve nada", () => {
      expect(() => wikisourceText("<div><p>Otra página.</p></div>")).toThrow("transcrito");
    });
  });

  describe("Gutenberg", () => {
    const text = gutenbergText(GUTENBERG);

    it("solo guarda lo que hay entre las marcas de inicio y fin", () => {
      expect(text).not.toContain("Project Gutenberg");
      expect(text).not.toContain("This eBook is for the use");
      expect(text).not.toContain("donation");
      expect(text).not.toContain("*** ");
    });

    it("quita los números de página, las notas, las imágenes, las tablas y las citas en bloque", () => {
      expect(text).toBe(
        [
          "== STORIES OF SYMPHONIC MUSIC ==",
          "CONTENTS",
          "== BEETHOVEN ==",
          "=== SYMPHONY IN C MINOR, NO. 5 ===",
          "The Fifth Symphony opens with four notes & a pause.",
          "It was first played in Vienna.",
        ].join("\n\n"),
      );
    });

    it("sin marcas de inicio y fin, no devuelve nada", () => {
      expect(() => gutenbergText("<html><body><p>Texto suelto.</p></body></html>")).toThrow(
        "marcas",
      );
    });
  });

  describe("LibreTexts", () => {
    const text = libretextsText(LIBRETEXTS);

    it("guarda el texto de los autores y la descripción de la guía de escucha", () => {
      expect(text).toBe(
        [
          "Wolfgang Amadeus Mozart (b. 1756-91) was born in Salzburg, Austria.",
          "The opera was a hit in Prague.",
          "Focus Composition:",
          "Mozart, Symphony No. 41 in C Major, K. 551 (1788)",
          "You can also find an animated listening guide at:",
          "Composer: Wolfgang Amadeus Mozart",
          "Composition: Symphony No. 41 in C Major, K. 551",
          "Form: sonata form",
          "What we want you to remember about this composition:",
          "It opens with a grand triplet motive.",
          "Full orchestra plays the opening triplet motive.",
          "Soprano sings over soft strings.",
          "I: Allegro Vivace",
          "The pianist improvises before the orchestra returns.",
          "The final phrase of the ritornello.",
          "See and in 6/8 meter.",
          "It is impossible to know how many more symphonies Mozart would have written.",
        ].join("\n\n"),
      );
    });

    it("no quedan imágenes, notas, direcciones, audio, intérpretes, minutos ni letras", () => {
      for (const absent of [
        "Barbara Krafft",
        "PageIndex",
        "Crowest",
        "youtube",
        "For audio",
        "Harnoncourt",
        "0:00",
        "1:25",
        "Deh vieni",
        "Ritornello",
        "Performing Forces",
        "Time index",
        "12:17",
        "Cadenza",
        "concludes",
        "EXPOSITION",
        "deh-vieni",
        "LibreTexts menu",
        "shared under",
      ]) {
        expect(text, absent).not.toContain(absent);
      }
    });

    it("sin el contenedor del texto, no devuelve nada", () => {
      expect(() => libretextsText("<html><body><p>Otra página.</p></body></html>")).toThrow(
        "contenido",
      );
    });
  });
});
