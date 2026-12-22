// The crests of the thirteen houses, drawn as shapes on a 24 x 24 box: the classical attribute of each god.
// f: filled outline (even-odd, so inner shapes cut holes); s: strokes 1.9 wide with round ends.

const dot = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

const SIGILS = {
  wolf: { f: "M3 2.5L8.6 7.4H15.4L21 2.5L20.6 12.6L16.4 16.6L13.9 21.5H10.1L7.6 16.6L3.4 12.6ZM6.9 11.2L10.6 13.1L8.3 14.2ZM17.1 11.2L13.4 13.1L15.7 14.2Z" },
  bolt: { f: "M14.8 1.5L4.8 13.4H11L8.6 22.5L19.2 9.6H12.9Z" },
  owl: { f: "M4 2.8L8 5Q12 4 16 5L20 2.8Q21.2 8 20 13Q18.6 20 12 22Q5.4 20 4 13Q2.8 8 4 2.8Z" + dot(8.4, 10, 2.7) + dot(15.6, 10, 2.7) + dot(8.4, 10, 1.1) + dot(15.6, 10, 1.1) + "M12 12.6L10.7 14.2L12 16.8L13.3 14.2Z" },
  caduceus: { f: dot(12, 3, 1.7) + "M11.1 5.8Q6.5 2.6 1.4 4.4Q3.2 9 11.1 9.2ZM12.9 5.8Q17.5 2.6 22.6 4.4Q20.8 9 12.9 9.2Z", s: "M12 5V22M12 20.5Q7.4 19 8.4 16.6Q9.4 14.9 12 14.2Q15.4 13.2 14.8 11M12 20.5Q16.6 19 15.6 16.6Q14.6 14.9 12 14.2Q8.6 13.2 9.2 11" },
  peacock: { f: dot(3.4, 11, 2.1) + dot(6.6, 5.6, 2.1) + dot(12, 3.4, 2.1) + dot(17.4, 5.6, 2.1) + dot(20.6, 11, 2.1) + "M12 9.6Q15.2 14 13.8 18.4L15 22H9L10.2 18.4Q8.8 14 12 9.6Z", s: "M12 16L4.4 11.6M12 15L7.6 7M12 14V5M12 15L16.4 7M12 16L19.6 11.6" },
  wheat: { f: "M12 1.4Q14.7 4.2 12 7.4Q9.3 4.2 12 1.4Z" + [8.6, 12.4, 16.2].map((y) => `M11.6 ${y + 2.4}Q6.6 ${y + 1.4} 6.2 ${y - 3}Q11 ${y - 2.2} 11.6 ${y + 2.4}ZM12.4 ${y + 2.4}Q17.4 ${y + 1.4} 17.8 ${y - 3}Q13 ${y - 2.2} 12.4 ${y + 2.4}Z`).join(""), s: "M12 9V22.4" },
  stag: { f: "M8.8 12.2Q12 10.4 15.2 12.2L14.3 18Q12 23.4 9.7 18ZM8.6 12.4L4.6 11.6L8.8 15ZM15.4 12.4L19.4 11.6L15.2 15Z", s: "M10.2 11.4Q5 9.4 4.8 2.6M5.3 6.6L2.2 5M7 9L8.6 4.6M13.8 11.4Q19 9.4 19.2 2.6M18.7 6.6L21.8 5M17 9L15.4 4.6" },
  grapes: { f: [[6.2, 10], [10.1, 10], [14, 10], [17.9, 10], [8.1, 13.6], [12, 13.6], [15.9, 13.6], [10.1, 17.2], [14, 17.2], [12, 20.7]].map(([x, y]) => dot(x, y, 1.75)).join("") + "M12.6 7.2Q13 2.4 19.4 2.2Q19.2 7 12.6 7.2Z", s: "M12 7.4Q11.6 4 8.8 2.6" },
  hammer: { f: "M3.6 3.6H16.4L20.6 6.8L16.4 10H3.6Z", s: "M10.4 10V21.6" },
  bow: { f: "M22.8 12L18.2 9.4V14.6Z", s: "M7.6 2.6Q20.6 12 7.6 21.4M7.6 2.6V21.4M2 12H18.6M2 12L4.6 9.8M2 12L4.6 14.2" },
  trident: { f: "M12 .8L9.7 5.6H14.3ZM4.6 2.4L2.4 7H6.8ZM19.4 2.4L17.2 7H21.6Z", s: "M12 5V22.4M4.6 6.4Q4.4 13.6 12 13.6Q19.6 13.6 19.4 6.4M9 17.6H15" },
  cypress: { f: "M12 1.2Q18.4 9 17.2 15.2Q16.2 19.2 12 19.2Q7.8 19.2 6.8 15.2Q5.6 9 12 1.2Z", s: "M12 19V22.6M8.4 22.4H15.6" },
  dove: { f: "M1.8 6Q9 5.2 12 10.8Q13 4.4 20.2 2.2Q20.2 9 16.6 12.8Q20 11.8 22.4 13.4Q20.6 15 18.2 15.6Q15 20.2 9.4 18.6L3.8 21.8L5.4 16.6Q8 15.6 9 14Q3.4 12 1.8 6Z" + dot(18.6, 13.8, 0.6) },
};

/** A crest as an inline SVG, in the current text colour. */
export function sigilSvg(key) {
  const g = SIGILS[key];
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${g.f}" fill="currentColor" fill-rule="evenodd"/>` +
    (g.s ? `<path d="${g.s}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>` : "") + "</svg>";
}

/** Draw a crest onto a 2D canvas: top-left at (x, y), `size` pixels across. */
export function drawSigil(ctx, key, x, y, size, colour) {
  const g = SIGILS[key];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.fillStyle = ctx.strokeStyle = colour;
  ctx.fill(new Path2D(g.f), "evenodd");
  if (g.s) {
    ctx.lineWidth = 1.9;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.stroke(new Path2D(g.s));
  }
  ctx.restore();
}
