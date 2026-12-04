export const FULL_QUAD = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
];

export function validQuad(points) {
  if (
    !Array.isArray(points) ||
    points.length !== 4 ||
    !points.every(
      (point) =>
        point &&
        [point.x, point.y].every(
          (coordinate) => Number.isFinite(coordinate) && coordinate >= 0 && coordinate <= 100,
        ),
    )
  )
    return false;
  return points.every((a, i) => {
    const b = points[(i + 1) % 4];
    const c = points[(i + 2) % 4];
    return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) > 0.01;
  });
}

export const cropReady = (crop) => !crop?.points || validQuad(crop.points);

// Map a point (u, v) in the output rectangle back into the source quadrilateral.
export function projectiveTransform([a, b, c, d]) {
  const dx1 = b.x - c.x,
    dx2 = d.x - c.x,
    dx3 = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y,
    dy2 = d.y - c.y,
    dy3 = a.y - b.y + c.y - d.y;
  const determinant = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / determinant;
  const h = (dx1 * dy3 - dx3 * dy1) / determinant;
  const ax = b.x - a.x + g * b.x;
  const bx = d.x - a.x + h * d.x;
  const ay = b.y - a.y + g * b.y;
  const by = d.y - a.y + h * d.y;
  return { ax, bx, cx: a.x, ay, by, cy: a.y, g, h };
}

const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

export function perspectiveCanvas(
  image,
  width,
  height,
  points,
  maxSize = 2048,
  output = document.createElement('canvas'),
) {
  if (!validQuad(points))
    throw new Error('画像の四隅を左上、右上、右下、左下の順に指定してください');
  const corners = points.map(({ x, y }) => ({ x: (x * width) / 100, y: (y * height) / 100 }));
  const [a, b, c, d] = corners;
  const outWidth = (distance(a, b) + distance(d, c)) / 2;
  const outHeight = (distance(a, d) + distance(b, c)) / 2;
  const scale = Math.min(1, maxSize / Math.max(outWidth, outHeight));
  output.width = Math.max(1, Math.round(outWidth * scale));
  output.height = Math.max(1, Math.round(outHeight * scale));

  // Read the bounding region at a bounded resolution, even for large uploads.
  const left = Math.floor(Math.min(...corners.map(({ x }) => x)));
  const top = Math.floor(Math.min(...corners.map(({ y }) => y)));
  const sourceWidth = Math.ceil(Math.max(...corners.map(({ x }) => x))) - left;
  const sourceHeight = Math.ceil(Math.max(...corners.map(({ y }) => y))) - top;
  const sourceScale = Math.min(1, (maxSize * 1.5) / Math.max(sourceWidth, sourceHeight));
  const source = document.createElement('canvas');
  source.width = Math.max(1, Math.round(sourceWidth * sourceScale));
  source.height = Math.max(1, Math.round(sourceHeight * sourceScale));
  const context = source.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#fff';
  context.fillRect(0, 0, source.width, source.height);
  context.drawImage(image, left, top, sourceWidth, sourceHeight, 0, 0, source.width, source.height);
  const { data } = context.getImageData(0, 0, source.width, source.height);
  const { ax, bx, cx, ay, by, cy, g, h } = projectiveTransform(
    corners.map(({ x, y }) => ({
      x: ((x - left) * source.width) / sourceWidth,
      y: ((y - top) * source.height) / sourceHeight,
    })),
  );
  const dest = output.getContext('2d');
  const pixels = dest.createImageData(output.width, output.height);
  const stride = source.width * 4;
  let index = 0;
  for (let row = 0; row < output.height; row++) {
    const v = (row + 0.5) / output.height;
    for (let column = 0; column < output.width; column++) {
      const u = (column + 0.5) / output.width;
      const w = 1 + g * u + h * v;
      const x = Math.max(0, Math.min(source.width - 1, (ax * u + bx * v + cx) / w - 0.5));
      const y = Math.max(0, Math.min(source.height - 1, (ay * u + by * v + cy) / w - 0.5));
      const x0 = Math.floor(x),
        y0 = Math.floor(y);
      const tx = x - x0,
        ty = y - y0;
      const leftTop = y0 * stride + 4 * x0;
      const rightTop = leftTop + (x0 + 1 < source.width ? 4 : 0);
      const rowOffset = y0 + 1 < source.height ? stride : 0;
      for (let channel = 0; channel < 3; channel++) {
        const i = leftTop + channel,
          j = rightTop + channel;
        const upper = data[i] + (data[j] - data[i]) * tx;
        const lower = data[i + rowOffset] + (data[j + rowOffset] - data[i + rowOffset]) * tx;
        pixels.data[index++] = upper + (lower - upper) * ty;
      }
      pixels.data[index++] = 255;
    }
  }
  dest.putImageData(pixels, 0, 0);
  return output;
}
