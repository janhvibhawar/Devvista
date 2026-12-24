import { PublicLayout } from '../components/PublicLayout.tsx'

export default function Home() {
  return (
    <PublicLayout>
      <div className="container-narrow">
        <div className="page-header">
          <div>
            <h1 className="page-title">Explore Developers</h1>
            <p className="page-description">
              Public developer search and showcase will be implemented in Phase F2.
            </p>
          </div>
        </div>
      </div>
    </PublicLayout>
  )
}
