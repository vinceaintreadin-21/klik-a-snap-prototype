import { LayoutGrid, List } from 'lucide-react'
import { cn } from '../../lib/utils'

export type ViewMode = 'list' | 'grid'

interface Props {
  value: ViewMode
  onChange: (value: ViewMode) => void
  variant?: 'default' | 'purple'
}

export default function ViewModeToggle({ value, onChange, variant = 'default' }: Props) {
  const isPurple = variant === 'purple'
  return (
    <div role="group" aria-label="Display view" className={`inline-flex shrink-0 items-center rounded-lg p-1 ${isPurple ? 'bg-purple-50' : 'bg-slate-100'}`}>
      {(['list', 'grid'] as const).map(mode => {
        const Icon = mode === 'list' ? List : LayoutGrid
        const label = mode === 'list' ? 'List view' : 'Grid view'
        return (
          <button
            key={mode}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={value === mode}
            onClick={() => onChange(mode)}
            className={cn(
              'grid size-8 place-items-center rounded transition-colors focus-visible:outline-2 focus-visible:outline-purple-600',
              value === mode
                ? 'bg-white text-purple-700 shadow-sm'
                : isPurple ? 'text-purple-300 hover:bg-white/60 hover:text-purple-600' : 'text-slate-400 hover:bg-white/60',
            )}
          >
            <Icon size={16} />
          </button>
        )
      })}
    </div>
  )
}
