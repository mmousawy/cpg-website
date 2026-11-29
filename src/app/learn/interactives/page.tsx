import LearnInteractivesOverview from '@/components/learn/LearnInteractivesOverview';
import { learnInteractivesHubCard } from '@/content/learn/interactives/catalog';
import { createMetadata } from '@/utils/metadata';

export const metadata = createMetadata({
  title: 'Interactive labs',
  description:
    'Hands-on photography learn tools — camera diagrams, exposure simulators, and more on their own pages.',
  canonical: '/learn/interactives',
  image: learnInteractivesHubCard.src,
});

export default function LearnInteractivesPage() {
  return (
    <LearnInteractivesOverview />
  );
}
