import React from 'react'
import OrderList from './sub/OrderList'
import OrderForm from './sub/OrderForm'
import ProductionGanttChart from '../ProductionGanttChart'
import { ordersToGanttTasks, toKstDateString } from '../ganttFromOrders.logic'

export default function ProductionOrdersFrame(props: any) {
  return (
    <section 
      id="prod-orders" 
      className="w-full shrink-0"
    >
      <div className="w-full max-w-5xl mx-auto flex flex-col px-4 sm:px-6 pt-4">
        <ProductionGanttChart tasks={ordersToGanttTasks(props.orders || [], toKstDateString())} />
        <OrderList {...props} />
        <OrderForm {...props} />
      </div>
    </section>
  )
}
