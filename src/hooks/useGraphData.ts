import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { GraphData, GraphNode, GraphEdge } from '@/types/graph';

export const useGraphData = () => {
  const [data, setData] = useState<GraphData>({ nodes: [], links: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        
        // 1. Fetch Nodes
        const { data: nodesData, error: nodesError } = await supabase
          .from('nodes')
          .select('*');

        if (nodesError) throw nodesError;

        // 2. Fetch Edges
        const { data: edgesData, error: edgesError } = await supabase
          .from('edges')
          .select('*');

        if (edgesError) throw edgesError;

        // 3. Format for Graph (edges -> links)
        // Note: react-force-graph expects 'source' and 'target' to be IDs initially
        const formattedLinks = (edgesData || []).map((edge) => ({
          ...edge,
          source: edge.source_id,
          target: edge.target_id,
        }));

        setData({
          nodes: (nodesData as GraphNode[]) || [],
          links: formattedLinks as unknown as GraphEdge[],
        });
      } catch (err: any) {
        console.error('Error fetching graph data:', err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchData();

    // 4. Realtime Subscription
    const nodesSubscription = supabase
      .channel('realtime-nodes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'nodes' }, () => {
        fetchData(); // 데이터 변경 시 재요청 (간단한 구현)
      })
      .subscribe();

    const edgesSubscription = supabase
      .channel('realtime-edges')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'edges' }, () => {
        fetchData();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(nodesSubscription);
      supabase.removeChannel(edgesSubscription);
    };
  }, []);

  return { data, loading, error };
};

