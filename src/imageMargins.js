export const MARGIN_EDGES = ['top', 'right', 'bottom', 'left'];
export const DEFAULT_IMAGE_MARGINS = {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
  color: '#ffffff',
  synced: false,
};

export function imageMarginsProblem(margins, { width, height }) {
  if (margins === undefined) return '';
  if (
    !margins ||
    !MARGIN_EDGES.every((edge) => Number.isFinite(margins[edge]) && margins[edge] >= 0) ||
    typeof margins.color !== 'string' ||
    !/^#[0-9a-f]{6}$/i.test(margins.color) ||
    typeof margins.synced !== 'boolean' ||
    (margins.synced && MARGIN_EDGES.some((edge) => margins[edge] !== margins.top))
  )
    return '余白には0以上の数値を指定してください';
  if (!MARGIN_EDGES.some((edge) => margins[edge] > 0)) return '';
  if (!(width > 0 && height > 0)) return '余白を設定するには作品の幅と高さを入力してください';
  if (margins.left + margins.right >= width || margins.top + margins.bottom >= height)
    return '左右の余白の合計は作品の幅未満、上下の合計は高さ未満にしてください';
  return '';
}

// Convert millimetres to fractions of the complete artwork face.
export function imageContentRect(margins, { width, height }) {
  if (!margins || !MARGIN_EDGES.some((edge) => margins[edge] > 0)) return null;
  const { top, right, bottom, left } = margins;
  return {
    x: left / width,
    y: top / height,
    width: (width - left - right) / width,
    height: (height - top - bottom) / height,
  };
}
