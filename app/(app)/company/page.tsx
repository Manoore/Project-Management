import { FeatureGate } from '@/components/FeatureGate';
import { CompanyView } from '@/components/CompanyView';

export default function CompanyPage() {
  return <FeatureGate feature="company"><CompanyView /></FeatureGate>;
}
