export interface Point2D {
  x: number;
  y: number;
}

export interface CadBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface CadCircle {
  id: string;
  layer: string;
  cx: number;
  cy: number;
  radius: number;
}

export interface CadChain {
  id: string;
  layer: string;
  points: Point2D[];
  closed: boolean;
}

export interface CadDocument {
  fileName: string;
  fileType: 'dxf' | 'svg';
  detectedUnits: 'inch' | 'mm' | 'unknown';
  chains: CadChain[];
  circles: CadCircle[];
  layers: string[];
  bounds: CadBounds;
}

export function computeCadBounds(chains: CadChain[], circles: CadCircle[]): CadBounds {
  const b: CadBounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const ch of chains) {
    for (const p of ch.points) {
      b.minX = Math.min(b.minX, p.x);
      b.maxX = Math.max(b.maxX, p.x);
      b.minY = Math.min(b.minY, p.y);
      b.maxY = Math.max(b.maxY, p.y);
    }
  }
  for (const c of circles) {
    b.minX = Math.min(b.minX, c.cx - c.radius);
    b.maxX = Math.max(b.maxX, c.cx + c.radius);
    b.minY = Math.min(b.minY, c.cy - c.radius);
    b.maxY = Math.max(b.maxY, c.cy + c.radius);
  }
  if (!Number.isFinite(b.minX)) return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  return b;
}

// Built-in 4" x 3" mounting plate DXF with 4x 0.25" bolt holes & 1.5" center bore
export const SAMPLE_BRACKET_DXF = `0
SECTION
2
HEADER
9
$INSUNITS
70
1
0
ENDSEC
0
SECTION
2
ENTITIES
0
LWPOLYLINE
8
OUTLINE
90
4
70
1
10
0.0
20
0.0
10
4.0
20
0.0
10
4.0
20
3.0
10
0.0
20
3.0
0
CIRCLE
8
POCKET
10
2.0
20
1.5
40
0.75
0
CIRCLE
8
HOLES
10
0.5
20
0.5
40
0.125
0
CIRCLE
8
HOLES
10
3.5
20
0.5
40
0.125
0
CIRCLE
8
HOLES
10
3.5
20
2.5
40
0.125
0
CIRCLE
8
HOLES
10
0.5
20
2.5
40
0.125
0
ENDSEC
0
EOF`;