import React from "react"

interface ProgressStep {
  label: string
  completed: boolean
  current?: boolean
}

interface ProgressWidgetProps {
  title?: string
  steps: ProgressStep[]
  progressPercentage: number
}

export default function ProgressWidget({ title = "진행 상태", steps, progressPercentage }: ProgressWidgetProps) {
  return (
    <div className="w-full flex flex-col gap-4 p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-sm transition-opacity duration-300 hover:opacity-95">
      <div className="flex justify-between items-center">
        <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{title}</h3>
        <span className="text-sm font-bold text-blue-600 dark:text-blue-400">{progressPercentage}%</span>
      </div>

      {/* Main Progress Bar */}
      <div className="relative w-full h-2 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
        <div 
          className="absolute top-0 left-0 h-full bg-blue-600 dark:bg-blue-500 rounded-full transition-all duration-700 ease-out"
          style={{ width: `${progressPercentage}%` }}
        />
      </div>

      {/* Step Indicators */}
      <div className="flex justify-between w-full mt-2">
        {steps.map((step, idx) => (
          <div key={idx} className="flex flex-col items-center gap-1.5 flex-1">
            <div className={`w-3 h-3 rounded-full border-2 transition-colors duration-300 ${
              step.completed 
                ? "bg-blue-600 border-blue-600 dark:bg-blue-500 dark:border-blue-500" 
                : step.current 
                  ? "bg-white border-blue-600 dark:bg-neutral-900 dark:border-blue-400" 
                  : "bg-white border-neutral-300 dark:bg-neutral-900 dark:border-neutral-700"
            }`} />
            <span className={`text-[10px] sm:text-xs font-medium text-center ${
              step.completed || step.current ? "text-neutral-900 dark:text-neutral-200" : "text-neutral-400 dark:text-neutral-600"
            }`}>
              {step.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
