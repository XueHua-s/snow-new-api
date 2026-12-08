import { createFileRoute } from '@tanstack/react-router'

import { PelicanShowcase } from '@/features/pelican-showcase'

export const Route = createFileRoute('/pelican-showcase/')({
  component: PelicanShowcase,
})
