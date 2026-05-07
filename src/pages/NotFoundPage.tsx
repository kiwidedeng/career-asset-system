import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold text-slate-900">页面不存在</h1>
      <p className="text-sm text-slate-600">你访问的地址不存在。</p>
      <Link
        to="/dashboard"
        className="inline-flex items-center rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
      >
        返回概览
      </Link>
    </div>
  )
}

