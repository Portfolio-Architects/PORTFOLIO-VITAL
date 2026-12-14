import React from 'react';

export function PortfolioDashboardViewSkeleton() {
  return (
    <div className="w-full flex flex-col gap-4 animate-pulse">
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,42fr)_minmax(0,58fr)] gap-4">
        <div className="min-w-0 flex flex-col gap-3.5 xl:h-[560px]">
          <div className="gov-panel flex-1 min-h-[388px] xl:min-h-0 flex flex-col overflow-hidden">
            <div className="gov-panel-header flex justify-between items-center px-4 py-2.5">
              <div className="w-32 h-5 bg-slate-200/80 rounded-[2px]" />
              <div className="w-32 h-7 bg-white border border-slate-200 rounded-[2px]" />
            </div>
            <div className="p-4 sm:p-5 flex-1 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="w-full min-w-0 flex justify-center items-center">
                <div className="w-[252px] h-[252px] rounded-full border-[30px] border-slate-100 flex flex-col items-center justify-center flex-shrink-0">
                  <div className="w-16 h-3 bg-slate-100 rounded mb-1.5" />
                  <div className="w-24 h-5 bg-slate-200/80 rounded" />
                </div>
              </div>
              <div className="w-full min-w-0 flex flex-col gap-3">
                <div className="w-full h-4 bg-slate-100 rounded-[2px]" />
                <div className="w-5/6 h-4 bg-slate-100 rounded-[2px]" />
                <div className="w-2/3 h-4 bg-slate-100 rounded-[2px]" />
                <div className="w-3/4 h-4 bg-slate-100 rounded-[2px]" />
              </div>
            </div>
          </div>

          <div className="gov-panel overflow-hidden shrink-0 grid grid-cols-2 divide-x divide-y divide-slate-200">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                data-testid="dashboard-skeleton-kpi-card"
                className="bg-white px-3.5 py-4 min-h-[58px] flex items-center justify-between gap-2"
              >
                <div className="w-16 h-3.5 bg-slate-200/80 rounded-[2px]" />
                <div className="w-20 h-4 bg-slate-200/80 rounded-[2px]" />
              </div>
            ))}
          </div>
        </div>

        <div className="min-w-0 flex flex-col xl:h-[560px]">
          <div className="gov-panel h-full flex flex-col overflow-hidden">
            <div className="gov-panel-header flex justify-between items-center px-4 py-2.5">
              <div className="w-36 h-5 bg-slate-200/80 rounded-[2px]" />
              <div className="w-32 h-7 bg-white border border-slate-200 rounded-[2px]" />
            </div>
            <div className="p-4 flex-1 flex flex-col">
              <div className="flex-1 flex flex-col gap-1.5 border border-slate-200 p-2 bg-white">
                {Array.from({ length: 12 }).map((_, idx) => (
                  <div key={idx} className="h-6 bg-slate-100/80 rounded-[1px]" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default PortfolioDashboardViewSkeleton;
