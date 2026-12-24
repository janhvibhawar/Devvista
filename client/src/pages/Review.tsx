import { AppLayout } from '../components/AppLayout.tsx'

export default function Review() {
  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Review &amp; Publish</h1>
          <p className="page-description">
            Draft editing, screenshot upload, approval, multi-platform publishing,
            retry, and scheduling will be implemented in Phase F4.
          </p>
        </div>
      </div>
    </AppLayout>
  )
}
