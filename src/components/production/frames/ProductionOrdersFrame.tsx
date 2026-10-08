import React from 'react'
import OrderList from './sub/OrderList'
import OrderForm from './sub/OrderForm'
import ProductionGanttChart from '../ProductionGanttChart'
import { ordersToGanttTasks, toKstDateString } from '../ganttFromOrders.logic'

export default function ProductionOrdersFrame(props: any) {
  return (
    <section 
      id="prod-orders" 
      className="w-full h-[100dvh] shrink-0 overflow-hidden"
      style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
    >
      <div className="w-full h-full relative pt-[calc(env(safe-area-inset-top)+1rem)] pb-[env(safe-area-inset-bottom)]">
        <div className="absolute inset-0 max-w-5xl mx-auto h-full flex flex-col px-4 sm:px-6">
          <div className="flex-1 min-h-0 overflow-y-auto scrollbar-hide pt-4">
            <ProductionGanttChart tasks={ordersToGanttTasks(props.orders || [], toKstDateString())} />
            <OrderList {...props} />
            <OrderForm {...props} />
            
            {/* Spacer for bottom scroll padding (Epic rule) */}
            <div className="h-[200px] shrink-0 w-full" />
          </div>
        </div>
      </div>
    </section>
  )
}
