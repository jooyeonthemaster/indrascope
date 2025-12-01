import { useState, useEffect } from 'react';
import { Play, Pause, Calendar } from 'lucide-react';

interface TimeControlsProps {
  currentDate: Date;
  onDateChange: (date: Date) => void;
  minDate?: Date;
  maxDate?: Date;
}

const TimeControls = ({
  currentDate,
  onDateChange,
  minDate = new Date('2010-01-01'),
  maxDate = new Date()
}: TimeControlsProps) => {
  const [isPlaying, setIsPlaying] = useState(false);
  
  // Animation Loop
  useEffect(() => {
    let interval: NodeJS.Timeout;
    
    if (isPlaying) {
      interval = setInterval(() => {
        const nextDate = new Date(currentDate);
        nextDate.setMonth(nextDate.getMonth() + 1); // 1달씩 증가
        
        if (nextDate > maxDate) {
          setIsPlaying(false); // 끝에 도달하면 정지
        } else {
          onDateChange(nextDate);
        }
      }, 500); // 0.5초마다 갱신
    }
    
    return () => clearInterval(interval);
  }, [isPlaying, currentDate, maxDate, onDateChange]);

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const timestamp = parseInt(e.target.value);
    onDateChange(new Date(timestamp));
  };

  return (
    <div className="fixed bottom-8 left-1/2 -translate-x-1/2 w-full max-w-2xl px-6 z-20">
      <div className="glass-panel rounded-2xl p-4 flex items-center gap-4">
        
        {/* Play/Pause Button */}
        <button
          onClick={() => setIsPlaying(!isPlaying)}
          className="flex items-center justify-center w-12 h-12 rounded-full bg-slate-900 text-white hover:bg-indra-blue transition-colors"
        >
          {isPlaying ? <Pause size={20} /> : <Play size={20} className="ml-1" />}
        </button>

        {/* Date Display */}
        <div className="flex flex-col items-start min-w-[100px]">
          <span className="text-xs text-slate-500 font-semibold uppercase tracking-wider flex items-center gap-1">
            <Calendar size={10} /> Current Time
          </span>
          <span className="text-2xl font-bold text-slate-800 font-mono">
            {currentDate.getFullYear()}.{String(currentDate.getMonth() + 1).padStart(2, '0')}
          </span>
        </div>

        {/* Slider */}
        <div className="flex-1 relative group">
          <input
            type="range"
            min={minDate.getTime()}
            max={maxDate.getTime()}
            value={currentDate.getTime()}
            onChange={handleSliderChange}
            className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indra-blue"
          />
          
          {/* Ticks (Optional visual aid) */}
          <div className="absolute -bottom-5 left-0 text-[10px] text-slate-400">2010</div>
          <div className="absolute -bottom-5 right-0 text-[10px] text-slate-400">NOW</div>
        </div>
      </div>
    </div>
  );
};

export default TimeControls;

