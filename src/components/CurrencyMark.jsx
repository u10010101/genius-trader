import React from 'react'
export default function CurrencyMark(){ return <div className="coin">¥</div> }
export function Money({value=0}){ return <>¥{Number(value).toLocaleString('zh-CN')}</> }
