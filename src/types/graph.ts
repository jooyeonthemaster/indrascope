export interface GraphNode {
  id: string;
  label: string;
  type: 'PERSON' | 'COMPANY' | 'EVENT' | 'SYSTEM';
  importance_score: number;
  summary?: string;
  image_url?: string;
  created_at: string;
  // Force Graph 3D adds these dynamically
  x?: number;
  y?: number;
  z?: number;
  __threeObj?: any;
}

export interface GraphEdge {
  id: string;
  source: string | GraphNode; // ID or Node object (after d3 processing)
  target: string | GraphNode;
  relation: string;
  evidence_url?: string;
  event_date?: string;
  is_verified: boolean;
  created_at: string;
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphEdge[]; // react-force-graph uses 'links' prop name
}

