import { AppLayout } from '../components/AppLayout.tsx'

export default function Dashboard() {
  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-description">
            Connected accounts, posting mode preferences, drafts, and schedule
            overview will be implemented in Phase F3.
          </p>
        </div>
      </div>
    </AppLayout>
  )
}
