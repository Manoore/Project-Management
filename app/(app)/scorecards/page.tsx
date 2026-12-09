import { FeatureGate } from '@/components/FeatureGate';
import { ScorecardsView } from '@/components/ScorecardsView';

export default function ScorecardsPage() {
  return <FeatureGate feature="scorecards"><ScorecardsView /></FeatureGate>;
}
