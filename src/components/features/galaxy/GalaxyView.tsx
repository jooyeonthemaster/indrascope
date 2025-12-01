'use client';

import dynamic from 'next/dynamic';
import { useMemo, useState, useCallback, useRef, useEffect } from 'react';
import { useGraphData } from '@/hooks/useGraphData';
import TimeControls from './TimeControls';
import ContextPanel from './ContextPanel';
import { GraphNode, GraphEdge } from '@/types/graph';

// 2D 그래프로 변경 (Obsidian 스타일)
const ForceGraph2D = dynamic(() => import('react-force-graph-2d'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-full w-full text-indra-blue animate-pulse">
      INDRA System Loading...
    </div>
  ),
});

const GalaxyView = () => {
  const { data, loading, error } = useGraphData();
  const [currentDate, setCurrentDate] = useState(new Date());
  
  // 하이라이트 상태 관리
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [highlightNodes, setHighlightNodes] = useState<Set<string>>(new Set());
  const [highlightLinks, setHighlightLinks] = useState<Set<GraphEdge>>(new Set());
  
  const fgRef = useRef<any>();
  
  // 노드 클릭 핸들러 (하이라이트 계산)
  const handleNodeClick = useCallback((node: GraphNode) => {
    const newHighlightNodes = new Set<string>();
    const newHighlightLinks = new Set<GraphEdge>();

    if (node) {
      newHighlightNodes.add(node.id);
      // 연결된 링크와 이웃 노드 찾기
      // 주의: react-force-graph가 source/target을 객체로 변환함
      filteredData.links.forEach((link: any) => {
        if (link.source.id === node.id || link.target.id === node.id) {
          newHighlightLinks.add(link);
          newHighlightNodes.add(link.source.id);
          newHighlightNodes.add(link.target.id);
        }
      });
    }

    setSelectedNode(node);
    setHighlightNodes(newHighlightNodes);
    setHighlightLinks(newHighlightLinks);

    if (node && fgRef.current) {
      fgRef.current.centerAt(node.x, node.y, 1000);
      fgRef.current.zoom(3, 1000);
    }
  }, [data]); // filteredData dependency handled via closure or prop? Better pass logic.

  // 날짜 기반 필터링
  const filteredData = useMemo(() => {
    if (!data.nodes.length) return { nodes: [], links: [] };

    const activeLinks = data.links.filter(link => {
      const linkDate = link.event_date ? new Date(link.event_date) : new Date(link.created_at);
      return linkDate <= currentDate;
    });

    const activeNodes = data.nodes.filter(node => {
      const nodeDate = new Date(node.created_at);
      const hasLink = activeLinks.some(l => 
        (typeof l.source === 'object' ? (l.source as any).id === node.id : l.source === node.id) || 
        (typeof l.target === 'object' ? (l.target as any).id === node.id : l.target === node.id)
      );
      return nodeDate <= currentDate || hasLink;
    }).map(node => ({
      ...node,
      val: (node.importance_score || 1)
    }));

    return { nodes: activeNodes, links: activeLinks };
  }, [data, currentDate]);

  const getNodeColor = useCallback((node: GraphNode) => {
    switch (node.type) {
      case 'PERSON': return '#26DE81';
      case 'COMPANY': return '#2E86DE';
      case 'EVENT': return '#FF4B4B';
      case 'SYSTEM': return '#6C5CE7';
      default: return '#94A3B8';
    }
  }, []);

  return (
    <div className="relative w-full h-screen bg-white overflow-hidden">
      {/* 헤더 */}
      <div className="absolute top-6 left-8 z-10 pointer-events-none select-none">
        <h1 className="cosmic-title text-3xl">
          INDRA <span className="text-sm font-normal text-slate-500 ml-1">v2.0</span>
        </h1>
        <p className="text-xs text-slate-400 tracking-[0.2em] mt-1">OBSIDIAN MODE</p>
      </div>

      <ForceGraph2D
        ref={fgRef}
        graphData={filteredData}
        backgroundColor="#FFFFFF"
        
        // 노드 렌더링
        nodeCanvasObject={(node: any, ctx, globalScale) => {
          const label = node.label;
          const fontSize = 12/globalScale;
          const radius = 5;
          const isSelected = node.id === selectedNode?.id;
          const isHighlighted = highlightNodes.has(node.id);
          const isDimmed = selectedNode && !isHighlighted; // 선택된게 있는데 하이라이트 아니면 딤 처리

          // 1. 노드 그리기
          ctx.beginPath();
          ctx.arc(node.x, node.y, radius, 0, 2 * Math.PI, false);
          
          if (isDimmed) {
            ctx.fillStyle = '#E2E8F0'; // 매우 연한 회색 (Dimmed)
          } else {
            ctx.fillStyle = getNodeColor(node);
          }
          ctx.fill();
          
          // 강조 효과 (Glow)
          if (isHighlighted || isSelected) {
            ctx.shadowColor = getNodeColor(node);
            ctx.shadowBlur = 15; // 빛나는 효과
            ctx.strokeStyle = getNodeColor(node);
            ctx.lineWidth = 2 / globalScale;
            ctx.stroke();
            ctx.shadowBlur = 0; // 리셋
          }

          // 2. 텍스트 그리기 (노드 아래)
          if (!isDimmed || isHighlighted) { // Dimmed 상태면 텍스트 숨길 수도 있음 (선택사항), 여기선 흐리게 표시
            ctx.font = `${isSelected ? 'bold ' : ''}${fontSize}px Sans-Serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillStyle = isDimmed ? '#CBD5E1' : '#334155';
            ctx.fillText(label, node.x, node.y + radius + 2);
          }
        }}
        nodeCanvasObjectMode={() => 'replace'}
        
        // 엣지 설정
        linkColor={(link: any) => highlightLinks.has(link) ? '#6C5CE7' : '#CBD5E1'} // 하이라이트 시 보라색
        linkWidth={(link: any) => highlightLinks.has(link) ? 3 : 1} // 하이라이트 시 굵게
        linkDirectionalParticles={(link: any) => highlightLinks.has(link) ? 4 : 0} // 하이라이트 된 것만 파티클
        linkDirectionalParticleSpeed={0.005}
        linkDirectionalParticleWidth={3}

        // 엣지 라벨
        linkCanvasObject={(link: any, ctx, globalScale) => {
          // 하이라이트 된 링크만 텍스트 표시 or 전체 표시? 
          // 전체 표시하되 딤 처리
          const isHighlighted = highlightLinks.has(link);
          const isDimmed = selectedNode && !isHighlighted;
          
          if (isDimmed) return; // Dimmed면 텍스트 숨김 (깔끔하게)

          const label = link.relation;
          if (!label) return;

          const start = link.source;
          const end = link.target;
          const textPos = {
            x: start.x + (end.x - start.x) / 2,
            y: start.y + (end.y - start.y) / 2,
          };

          const fontSize = 10/globalScale;
          ctx.font = `${fontSize}px Sans-Serif`;
          const textWidth = ctx.measureText(label).width;
          const bckgDimensions = [textWidth, fontSize].map(n => n + fontSize * 0.2);

          ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
          ctx.fillRect(textPos.x - bckgDimensions[0] / 2, textPos.y - bckgDimensions[1] / 2, ...bckgDimensions as [number, number]);

          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = isHighlighted ? '#6C5CE7' : '#64748B';
          ctx.fillText(label, textPos.x, textPos.y);
        }}
        linkCanvasObjectMode={() => 'after'}

        d3VelocityDecay={0.3}
        d3AlphaDecay={0.02}
        onEngineStop={() => fgRef.current?.zoomToFit(400)}
        
        onNodeClick={(node) => handleNodeClick(node as GraphNode)}
        onBackgroundClick={() => {
          setSelectedNode(null);
          setHighlightNodes(new Set());
          setHighlightLinks(new Set());
        }}
      />

      <ContextPanel 
        selectedNode={selectedNode} 
        onClose={() => {
          setSelectedNode(null);
          setHighlightNodes(new Set());
          setHighlightLinks(new Set());
        }} 
      />

      <TimeControls 
        currentDate={currentDate} 
        onDateChange={setCurrentDate}
      />
    </div>
  );
};

export default GalaxyView;
