import { NavLink, Outlet } from 'react-router-dom'

const dataManagementItems = [
  { to: '/data/personal-info', label: '个人信息' },
  { to: '/data/education', label: '教育经历' },
  { to: '/data/work-experience', label: '工作经历' },
  { to: '/data/key-achievements', label: '核心成果' },
  { to: '/data/atomic-experiences', label: '原子经历' },
  { to: '/data/capabilities', label: '标签配置' },
  { to: '/data/resume-smart-import', label: '简历智能导入' },
] as const

const toolItems = [{ to: '/resume', label: '简历生成器' }] as const

const aiCapabilityItems = [{ to: '/ai/settings', label: 'AI 设置' }] as const

const backupItems = [{ to: '/backup', label: '数据备份与恢复', end: true as const }] as const

function NavItem({ to, label, end }: { to: string; label: string; end?: boolean }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        [
          'block rounded-md px-3 py-2 text-sm font-medium transition',
          isActive
            ? 'bg-slate-900 text-white'
            : 'text-slate-700 hover:bg-slate-200 hover:text-slate-900',
        ].join(' ')
      }
    >
      {label}
    </NavLink>
  )
}

export function AppLayout() {
  return (
    <div className="min-h-full bg-slate-50">
      <div className="mx-auto flex min-h-full w-full max-w-6xl gap-6 px-4 py-6">
        <aside className="w-60 shrink-0">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-4">
              <div className="text-base font-semibold text-slate-900">
                Career Asset
              </div>
              <div className="mt-1 text-xs text-slate-500">
                职业资产管理系统（本地 MVP）
              </div>
            </div>

            <div className="space-y-4">
              <section>
                <div className="mb-2 text-xs font-semibold text-slate-500">
                  数据管理
                </div>
                <nav className="space-y-1">
                  {dataManagementItems.map((item) => (
                    <NavItem key={item.to} to={item.to} label={item.label} />
                  ))}
                </nav>
              </section>

              <section>
                <div className="mb-2 text-xs font-semibold text-slate-500">
                  工具
                </div>
                <nav className="space-y-1">
                  {toolItems.map((item) => (
                    <NavItem key={item.to} to={item.to} label={item.label} />
                  ))}
                </nav>
              </section>

              <section>
                <div className="mb-2 text-xs font-semibold text-slate-500">AI 能力</div>
                <nav className="space-y-1">
                  {aiCapabilityItems.map((item) => (
                    <NavItem key={item.to} to={item.to} label={item.label} />
                  ))}
                </nav>
              </section>

              <section>
                <div className="mb-2 text-xs font-semibold text-slate-500">备份</div>
                <nav className="space-y-1">
                  {backupItems.map((item) => (
                    <NavItem key={item.to} to={item.to} label={item.label} end={'end' in item ? item.end : undefined} />
                  ))}
                </nav>
              </section>
            </div>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}

