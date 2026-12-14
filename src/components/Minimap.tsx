import React from 'react';
import { MinimapSnapshot } from '../game/types';

interface MinimapProps {
  data: MinimapSnapshot;
}

export const Minimap: React.FC<MinimapProps> = ({ data }) => {
  const size = 144;
  const worldSpan = data.playableHalf * 2;
  const toMap = (coord: number) => ((coord + data.playableHalf) / worldSpan) * size;
  const scale = size / worldSpan;

  const px = toMap(data.playerX);
  const py = toMap(data.playerZ);
  // In Three.js: yaw=0 faces +Z (down on XZ map), +yaw turns counter-clockwise (+X = right)
  const deg = (-data.playerYaw * 180) / Math.PI + 180;

  return (
    <div className="relative w-[144px] h-[144px] bg-[#0e131a]/92 border border-slate-700/80 rounded-md overflow-hidden shadow-lg">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="block">
        {/* Sector road crosshairs */}
        <rect x={size * 0.47} y={4} width={size * 0.06} height={size - 8} fill="#1f2937" />
        <rect x={4} y={size * 0.47} width={size - 8} height={size * 0.06} fill="#1f2937" />
        <circle cx={size / 2} cy={size / 2} r={10} fill="#283344" stroke="rgba(245,158,11,0.4)" strokeWidth="1" />

        {/* Unopened supply crates */}
        {data.crates.map((c, idx) => (
          <rect
            key={idx}
            x={toMap(c.x) - (c.isAirdrop ? 2.5 : 1.5)}
            y={toMap(c.z) - (c.isAirdrop ? 2.5 : 1.5)}
            width={c.isAirdrop ? 5 : 3}
            height={c.isAirdrop ? 5 : 3}
            fill={c.isAirdrop ? '#f59e0b' : '#38bdf8'}
          />
        ))}

        {/* Gunfire audio pings */}
        {data.pingEnemies.map((ping, idx) => {
          const opacity = Math.max(0, 1 - ping.age / 2.4);
          return (
            <circle
              key={idx}
              cx={toMap(ping.x)}
              cy={toMap(ping.z)}
              r={2.5 + ping.age * 1.8}
              fill={`rgba(239, 68, 68, ${opacity * 0.8})`}
            />
          );
        })}

        {/* Next safe zone ring */}
        <circle
          cx={toMap(data.nextStormX)}
          cy={toMap(data.nextStormZ)}
          r={Math.max(2, data.nextStormRadius * scale)}
          fill="none"
          stroke="rgba(248, 250, 252, 0.5)"
          strokeWidth="1"
          strokeDasharray="3 2"
        />

        {/* Current active storm boundary */}
        <circle
          cx={toMap(data.stormX)}
          cy={toMap(data.stormZ)}
          r={Math.max(2, data.stormRadius * scale)}
          fill="none"
          stroke="#f59e0b"
          strokeWidth="1.5"
        />

        {/* Friendly squadmates */}
        {data.allies.map((ally, idx) =>
          ally.alive ? (
            <circle
              key={`ally_${idx}`}
              cx={toMap(ally.x)}
              cy={toMap(ally.z)}
              r={3.2}
              fill="#34d399"
              stroke="#0b0e12"
              strokeWidth="1"
            />
          ) : null
        )}

        {/* Player directional chevron */}
        <g transform={`translate(${px}, ${py}) rotate(${deg})`}>
          <polygon points="0,-5.5 4,4.5 0,2.5 -4,4.5" fill="#fbbf24" stroke="#0b0e12" strokeWidth="1" />
        </g>
      </svg>
    </div>
  );
};
