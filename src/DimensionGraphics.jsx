import { format } from './domain.js';
import { dimensionLength } from './dimensionLines.js';

export function DimensionDot({ point, scale = 1 }) {
  return (
    point && (
      <circle
        cx={point.x}
        cy={point.y}
        r={4 * scale}
        fill="#1666d8"
        stroke="#fff"
        strokeWidth={1.5 * scale}
        pointerEvents="none"
        data-dimension-point=""
      />
    )
  );
}

export function DimensionMark({ line, start, end, scale = 1, interactive = false, draft = false }) {
  const middle = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  return (
    <g
      className="custom-dimension"
      data-dimension-id={draft ? undefined : line.id}
      data-dimension-draft={draft ? '' : undefined}
      pointerEvents={interactive ? 'visiblePainted' : 'none'}
    >
      {interactive && (
        <>
          <line
            x1={start.x}
            y1={start.y}
            x2={end.x}
            y2={end.y}
            stroke="transparent"
            strokeWidth={16 * scale}
            pointerEvents="stroke"
          />
          <circle cx={start.x} cy={start.y} r={8 * scale} fill="transparent" />
          <circle cx={end.x} cy={end.y} r={8 * scale} fill="transparent" />
        </>
      )}
      <line
        x1={start.x}
        y1={start.y}
        x2={end.x}
        y2={end.y}
        stroke="#fff"
        strokeWidth={4 * scale}
        pointerEvents="none"
      />
      <line
        x1={start.x}
        y1={start.y}
        x2={end.x}
        y2={end.y}
        stroke="currentColor"
        strokeWidth={2 * scale}
        strokeDasharray={draft ? `${5 * scale} ${3 * scale}` : undefined}
        pointerEvents="none"
      />
      {!start.clipped && <DimensionDot point={start} scale={scale} />}
      {!end.clipped && <DimensionDot point={end} scale={scale} />}
      <text
        x={middle.x}
        y={middle.y - 8 * scale}
        textAnchor="middle"
        fontSize={12 * scale}
        fill="currentColor"
        stroke="#fff"
        strokeWidth={3 * scale}
      >
        {format(dimensionLength(line))} mm
      </text>
    </g>
  );
}
