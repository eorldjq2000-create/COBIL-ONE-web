"use client"

import React from 'react'
import OrderList from './sub/OrderList'
import OrderForm from './sub/OrderForm'

export default function ProductionOrdersFrame(props: any) {
  return (
    <div id="prod-orders" className="w-full h-full snap-start relative pt-[calc(env(safe-area-inset-top)+1rem)] pb-[env(safe-area-inset-bottom)] overflow-hidden">
      <div className="absolute inset-0 max-w-5xl mx-auto h-full flex flex-col px-4 sm:px-6">
        <div className="flex-1 overflow-y-auto pb-24 scrollbar-hide pt-4">
          <OrderList {...props} />
          <OrderForm {...props} />
        </div>
      </div>
    </div>
  )
}
