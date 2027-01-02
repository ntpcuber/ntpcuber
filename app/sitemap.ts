import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/site'

const routes: { path: string; priority: number }[] = [
  { path: '', priority: 1 },
  { path: '/courses', priority: 0.9 },
  { path: '/courses/3x3-beginner', priority: 0.9 },
  { path: '/coaching', priority: 0.9 },
  { path: '/resources', priority: 0.8 },
  { path: '/resources/notation', priority: 0.7 },
  { path: '/resources/2x2/cll', priority: 0.7 },
  { path: '/resources/2x2/eg1', priority: 0.7 },
  { path: '/resources/2x2/eg2', priority: 0.7 },
  { path: '/resources/3x3/zbll', priority: 0.7 },
  { path: '/resources/megaminx/4lll', priority: 0.7 },
]

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date()
  return routes.map(({ path, priority }) => ({
    url: `${SITE_URL}${path}`,
    lastModified,
    changeFrequency: 'monthly',
    priority,
  }))
}
