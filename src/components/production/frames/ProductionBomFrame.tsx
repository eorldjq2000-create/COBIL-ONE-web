import React from 'react'
import BomList from './sub/BomList'
import BomForm from './sub/BomForm'

export default function ProductionBomFrame(props: any) {
  return (
    <section 
      id="prod-boms" 
      className="w-full shrink-0"
    >
      <div className="w-full max-w-5xl mx-auto flex flex-col px-4 sm:px-6 pt-4">
        <BomList {...props} />
        <BomForm {...props} />
      </div>
    </section>
  )
}
