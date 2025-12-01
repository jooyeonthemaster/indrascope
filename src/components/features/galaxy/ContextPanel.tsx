import { X, ExternalLink, ShieldAlert, Building, Users, Zap } from 'lucide-react';
import { GraphNode } from '@/types/graph';

interface ContextPanelProps {
  selectedNode: GraphNode | null;
  onClose: () => void;
}

const ContextPanel = ({ selectedNode, onClose }: ContextPanelProps) => {
  if (!selectedNode) return null;

  const getIcon = () => {
    switch (selectedNode.type) {
      case 'EVENT': return <ShieldAlert className="text-indra-red" size={24} />;
      case 'COMPANY': return <Building className="text-indra-blue" size={24} />;
      case 'PERSON': return <Users className="text-indra-green" size={24} />;
      default: return <Zap className="text-yellow-400" size={24} />;
    }
  };

  const getTypeLabel = () => {
    switch (selectedNode.type) {
      case 'EVENT': return 'INCIDENT REPORT';
      case 'COMPANY': return 'CORPORATE ENTITY';
      case 'PERSON': return 'KEY PERSON';
      default: return 'SYSTEM NODE';
    }
  };

  // 날짜 포맷팅
  const dateStr = new Date(selectedNode.created_at).toLocaleDateString('ko-KR');

  return (
    <div className="fixed top-24 right-8 w-80 z-20 animate-in slide-in-from-right-10 duration-300">
      <div className="glass-panel rounded-xl overflow-hidden border-l-4 border-l-indra-blue shadow-2xl">
        {/* Header */}
        <div className="bg-slate-50/80 p-4 flex items-start justify-between border-b border-slate-200">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white rounded-lg shadow-sm">
              {getIcon()}
            </div>
            <div>
              <div className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                {getTypeLabel()}
              </div>
              <h2 className="text-lg font-bold text-slate-900 leading-tight">
                {selectedNode.label}
              </h2>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 bg-white/60">
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-500 font-medium">Detection Date</span>
            <span className="font-mono text-slate-700 bg-slate-100 px-2 py-1 rounded">
              {dateStr}
            </span>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              AI Analysis Summary
            </span>
            <p className="text-sm text-slate-700 leading-relaxed bg-indigo-50/50 p-3 rounded-lg border border-indigo-100/50">
              {selectedNode.summary || "데이터베이스에 상세 분석 내용이 없습니다. AI 분석 요청이 필요합니다."}
            </p>
          </div>

          {selectedNode.image_url && (
            <div className="mt-4 rounded-lg overflow-hidden border border-slate-100">
              <img 
                src={selectedNode.image_url} 
                alt={selectedNode.label}
                className="w-full h-32 object-cover"
              />
            </div>
          )}

          {/* Footer / Actions */}
          <div className="pt-2 flex gap-2">
             <button className="flex-1 flex items-center justify-center gap-2 py-2 text-xs font-bold text-white bg-slate-900 rounded-lg hover:bg-indigo-600 transition-colors shadow-lg shadow-indigo-200/50">
               <Zap size={14} />
               DEEP SCAN
             </button>
             <button className="px-3 py-2 text-slate-500 hover:bg-slate-100 rounded-lg transition-colors border border-slate-200">
               <ExternalLink size={16} />
             </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ContextPanel;

