import { useParams } from 'react-router-dom'
import { PublicLayout } from '../components/PublicLayout.tsx'

export default function Profile() {
  const { username } = useParams()
  return (
    <PublicLayout>
      <div className="container-narrow">
        <div className="page-header">
          <div>
            <h1 className="page-title">Developer Profile</h1>
            <p className="page-description">
              Public portfolio for @{username ?? 'developer'} will be implemented in
              Phase F2.
            </p>
          </div>
        </div>
      </div>
    </PublicLayout>
  )
}
