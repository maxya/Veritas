export function portrait() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = "#85929b";
  g.fillRect(0, 0, 512, 512);
  function oval(x, y, w, h, color, edge = color) {
    g.save();
    g.translate(x, y);
    g.scale(w, h);
    const shade = g.createRadialGradient(-0.1, -0.1, 0, 0, 0, 1);
    shade.addColorStop(0, color);
    shade.addColorStop(1, edge);
    g.fillStyle = shade;
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  oval(256, 565, 235, 130, "#25364a");
  oval(256, 409, 76, 98, "#ba7c57", "#7e4d34");
  oval(256, 189, 156, 171, "#543629", "#211613");
  for (const x of [116, 396]) oval(x, 260, 24, 48, "#994f35", "#dca078");
  oval(256, 263, 141, 178, "#ffe7cc", "#b4714f");
  oval(256, 319, 112, 121, "#ffdab1", "#99513300");
  for (const x of [197, 315]) {
    oval(x, 227, 60, 42, "#6a3c2d", "#9d533200");
    oval(x, 202, 45, 9, "#3d251b", "#714331");
    oval(x, 233, 34, 15, "#331e15");
    oval(x, 235, 33, 13, "#fff8ee", "#ceac96");
    oval(x, 234, 13, 13, "#976c49", "#1a1311");
    oval(x, 234, 8, 9, "#100a0a");
    oval(x-4, 230, 3, 3, "#fff");
    oval(x, 292, 54, 40, "#cf715b88", "#cd664400");
  }
  oval(256, 274, 29, 51, "#a0593b", "#ad624600");
  oval(256, 304, 32, 14, "#9d583f", "#ac614600");
  oval(256, 268, 14, 46, "#ffe8cb", "#efb78900");
  oval(256, 298, 20, 14, "#ffe5c6", "#b4684200");
  for (const x of [240, 272]) oval(x, 307, 8, 4, "#592e23", "#733b28");
  oval(256, 367, 42, 12, "#95482e", "#a3563500");
  oval(256, 349, 47, 14, "#d17d6a", "#b55e4f");
  oval(256, 346, 51, 3, "#4f221a", "#812f25");
  return c.toDataURL().split(",")[1];
}
