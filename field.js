/* Known-count artificial field for repeatable tracking tests. Distances in pixels.
 The camera travels north. The tracker only receives RGBA, never plant locations. */

function makeField() {
  let seed = 9310;

  function r() {
    seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
    return seed / 4294967296;
  }
  const range = (a, b)=>a + (b - a) * r(), choose = (arr)=>arr[Math.floor(arr.length * r())];
  const w = 1024, h = 576, step = 1160, height = step * 3, field = document.createElement('canvas');
  field.width = w;
  field.height = height;
  const c = field.getContext('2d'), tau = Math.PI * 2;

  function ellipse(x, y, a, b, fill, rotation = 0) {
    c.beginPath();
    c.ellipse(x, y, a, b, rotation, 0, tau);
    c.fillStyle = fill;
    c.fill();
  }

  function seg(x, y, u, v, width, col) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.lineWidth = width;
    c.strokeStyle = col;
    c.stroke();
  }
  c.fillStyle = '#685043';
  c.fillRect(0, 0, w, height);
  for(let i = 0; i < 46000; i++){
    const x = range(-5, w), y = r() * height;
    if (x > 207 && x < 815) continue;
    const a = range(.65, 6.5);
    ellipse(x, y, a, a * r() + .5, choose([
      '#34221d80',
      '#513c35a8',
      '#ad8a6c66',
      '#d5ae8059',
      '#84665688',
      '#311c1488'
    ]), r() * 3);
  }
  for (const x of [
    76,
    146,
    879,
    954
  ]){
    seg(x, 0, x, height, 8, '#301f152b');
    seg(x + 7, 0, x + 7, height, 3, '#ceb09326');
  }
  c.fillStyle = '#212c24';
  c.fillRect(182, 0, 660, height);
  for(let i = 0; i < 2300; i++){
    const x = range(182, 842), y = range(0, height);
    seg(x, y, x + range(-12, 12), y + range(-60, 60), range(.8, 4), choose([
      '#e0f7ea0b',
      '#011e1852',
      '#14191533'
    ]));
  }
  for (const x of [
    182,
    842
  ]){
    seg(x, 0, x, height, 7, '#311d1597');
    seg(x, 0, x, height, 3, '#8c8f78');
  }

  function leaf(len, width, hue, lit) {
    const path = new Path2D();
    path.moveTo(0, 0);
    for (const side of [
      1,
      -1
    ]){
      for(let j = 1; j < 17; j++){
        const f = side === 1 ? j / 17 : 1 - j / 17;
        const z = width * Math.pow(Math.sin(Math.PI * f), .84) * (1.21 - f * .44);
        path.lineTo(f * len + (j % 2 ? .038 : 0) * len, side * z * (j % 2 ? 1.08 : .75) * range(.92, 1.08));
      }
      path.lineTo(side === 1 ? len : 0, 0);
    }
    const grd = c.createLinearGradient(0, -width, 0, width);
    for (const [f, b] of [
      [
        0,
        1.1
      ],
      [
        .46,
        .91
      ],
      [
        .5,
        .77
      ],
      [
        .52,
        1.15
      ],
      [
        1,
        .93
      ]
    ])grd.addColorStop(f, 'hsl(' + hue + ', ' + (lit < 23 ? 38 : 43) + '%, ' + lit * b + '%)');
    c.fillStyle = grd;
    c.fill(path);
    seg(0, 0, len * .93, 0, len * .018, '#deefad57');
    for(let i = 1; i <= 5; i++)for (let k of [
      -1,
      1
    ]){
      const f = i * .14;
      seg(len * (f - .1), 0, len * (f + .08), width * k * .79 * Math.sin(Math.PI * f), .72, '#d6fabd30');
    }
  }

  function frond(x, y, angle, L, lightness) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    const hue = range(88, 139), bend = range(-.16, .16);
    seg(0, 0, L, 0, L * .015, '#7f9a4a');
    for(let j = 0; j < 4; j++){
      const f = .17 + j * .2;
      for (const s of [
        1,
        -1
      ]){
        const a = L * range(.22, .32) * (1 - f * .24);
        c.save();
        c.translate(f * L + range(-4, 4), 0);
        c.rotate((1.21 - .47 * f + range(-.2, .2)) * s + bend);
        leaf(a, a * range(.23, .4), hue + range(-4, 4), lightness + range(-3, 4));
        c.restore();
      }
    }
    c.translate(.85 * L, 0);
    c.rotate(bend);
    leaf(L * .34, L * .121, hue, lightness + 2);
    c.restore();
  }

  function plant(x, y, size, lightness) {
    ellipse(x + 8, y + 14, size * 1.08, size * .94, 'rgba(0,16,6,.38)');
    for(let i = 0; i < 17; i++){
      frond(x + range(-17, 17), y + range(-18, 18), i * tau / 17 + range(-.25, .25), size * range(.76, 1.1), lightness + range(-5, 3));
    }
    for(let i = 0; i < 8; i++)frond(x + range(-10, 10), y + range(-10, 10), i * tau / 8 + range(-.2, .2), size * range(.47, .84), lightness + range(3, 11));
  }
  const blossoms = [];
  for(let j = 0; j < 3; j++){
    const y = j * step;
    for(let i = 0; i < 8; i++)for (const x of [
      -70,
      1094
    ])plant(x + range(-30, 30), y + 30 + i * 152, range(118, 171), 20);
    for(let i = 0; i < 6; i++) for (let k = 0; k < 4; k++){
      const X = 250 + k * 175 + range(-35, 35), Y = y + 155 + i * 165 + range(-30, 30);
      plant(X, Y, range(118, 168), range(18, 27));
    }
    for(let i = 0; i < 9; i++){
      const x = range(264, 760), Y = y + 171 + i * 99;
      frond(x, Y, r() * tau, range(83, 139), range(29, 37));
    }
    const num = [
      14,
      12,
      11
    ][j];
    for(let i = 0; i < num; i++){
      const Y = y + 135 + i * 887 / (num - 1) + range(-17, 17);
      let x;
      do {
        x = range(235, 790);
      }while (blossoms.some(([X, yy])=>Math.hypot(X - x, yy - Y) < 102))
      blossoms.push([
        x,
        Y,
        range(10, 15)
      ]);
    }
    if (j > 0) {
      c.fillStyle = '#384839';
      c.fillRect(182, y - 19, 660, 38);
      seg(179, y + 4, 845, y + 4, 3, '#151b12');
      seg(179, y, 845, y, 4, '#f6f2da');
      for (const x of [
        177,
        847
      ]){
        c.fillStyle = '#e3e2c9';
        c.fillRect(x - 7, y - 15, 14, 30);
        c.fillStyle = '#e86e34';
        c.fillRect(x - 7, y - 11, 14, 11);
      }
    }
  }
  for (let [x, y, l] of blossoms){
    c.save();
    c.translate(x, y);
    c.rotate(r() * tau);
    seg(0, 0, 29, -33, 2, '#95a55a');
    ellipse(0, 2, l + .5, l + 1, '#061805a1');
    for(let j = 0; j < 6; j++){
      c.rotate(tau / 6);
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(l * .43, l * .57, l, 0);
      c.quadraticCurveTo(l * .43, -l * .51, 0, 0);
      c.fillStyle = choose([
        '#ffe332',
        '#ffe971',
        '#ffd729',
        '#ffed5b'
      ]);
      c.fill();
    }
    ellipse(0, 0, l * .29, l * .29, '#ffb000');
    ellipse(0, -1, 1.6, 1.6, '#ffeba6');
    c.restore();
  }
  // A subtle luminance texture keeps soil, plastic and leaves distinct.
  const im = c.getImageData(0, 0, w, height), p = im.data;
  for(let k = 0; k < p.length; k += 4){
    const z = (r() - .5) * 14;
    p[k] += z;
    p[k + 1] += z;
    p[k + 2] += z;
  }
  c.putImageData(im, 0, 0);
  const speed = 132, duration = (height - h) / speed;
  return {
    w,
    h,
    duration,
    marks: [
      0,
      (step - h / 2) / speed,
      (2 * step - h / 2) / speed
    ],
    known: [
      11,
      12,
      14
    ],
    render (ctx, t) {
      ctx.drawImage(field, 0, Math.round(height - h - speed * t), w, h, 0, 0, w, h);
    }
  };
}
