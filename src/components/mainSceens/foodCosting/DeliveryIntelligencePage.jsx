import React, { useEffect, useState } from 'react';
import { Button, Spin, Tag, Typography } from 'antd';
import {
  DollarOutlined,
  RiseOutlined,
  StarOutlined,
  TruckOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import PageHeaderSection from '../../common/PageHeaderSection';
import DeliveryIntelligence from './DeliveryIntelligence';
import useStore from '../../../store/store';

const { Text, Title, Paragraph } = Typography;

const getPlanName = (plan) =>
  String(plan?.key || plan?.name || plan?.display_name || plan?.package_name || '')
    .trim()
    .toLowerCase();

const isPaidFoodCostingPlan = (planName) =>
  planName.includes('grow') || planName.includes('pro');

const BENEFITS = [
  {
    icon: <TruckOutlined className="text-[#FF8132]" />,
    title: 'See profit by platform',
    body: 'Know whether DoorDash, Uber Eats, and other apps add profit or just volume.',
  },
  {
    icon: <DollarOutlined className="text-[#FF8132]" />,
    title: 'Price to your target margin',
    body: 'Set delivery prices against food cost, fees, and labor so each order still pays.',
  },
  {
    icon: <RiseOutlined className="text-[#FF8132]" />,
    title: 'Spot weak items fast',
    body: 'Find dishes that lose money on delivery before you keep promoting them.',
  },
  {
    icon: <StarOutlined className="text-[#FF8132]" />,
    title: 'Get insights from LIO',
    body: 'Review one change at a time to improve delivery contribution.',
  },
];

const DeliveryIntelligenceLiteUpgrade = ({ planName }) => {
  const navigate = useNavigate();
  const planLabel = planName
    ? `${planName.charAt(0).toUpperCase()}${planName.slice(1)} Plan`
    : 'Lite Plan';

  return (
    <div className="p-2 md:p-4">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="m-0 text-2xl font-bold text-[#FF8132] md:text-3xl">
            Delivery Intelligence
          </h1>
          <p className="mb-0 mt-1 text-sm text-gray-600">
            Are your third-party delivery sales adding profit or just volume?
          </p>
        </div>
        <Tag className="!m-0 w-fit rounded-full border-orange-200 bg-orange-50 px-3 py-1 text-orange-700">
          {planLabel}
        </Tag>
      </div>

      <div className="overflow-hidden rounded-2xl border border-orange-100 bg-white shadow-sm">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div className="flex flex-col justify-center bg-gradient-to-br from-[#FFF8F1] to-white p-6 sm:p-8">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-100">
              <TruckOutlined className="text-3xl text-[#FF8132]" />
            </div>
            <Title level={3} className="!mb-2 !text-gray-900">
              Delivery Intelligence is on Grow and Pro
            </Title>
            <Paragraph className="mb-6 text-gray-600">
              Lite includes your budget and Close Day. Upgrade to Growlio Grow to see whether
              third-party delivery is making money after food cost, fees, and labor.
            </Paragraph>
            <Button
              type="primary"
              size="large"
              className="!h-12 w-full max-w-sm !bg-[#FF8132] hover:!bg-[#EB5B00] border-none font-semibold"
              onClick={() => navigate('/dashboard/pricing')}
            >
              Upgrade to Growlio Grow
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-orange-50 p-6 sm:grid-cols-2 sm:p-8 lg:border-l lg:border-t-0">
            {BENEFITS.map((item) => (
              <div key={item.title} className="flex gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50">
                  {item.icon}
                </div>
                <div>
                  <Text strong className="text-gray-900">
                    {item.title}
                  </Text>
                  <p className="mb-0 mt-1 text-sm leading-relaxed text-gray-600">{item.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

const DeliveryIntelligencePage = () => {
  const navigate = useNavigate();
  const fetchCurrentSubscriptionDetails = useStore(
    (s) => s.fetchCurrentSubscriptionDetails
  );
  const [planLoading, setPlanLoading] = useState(true);
  const [allowed, setAllowed] = useState(false);
  const [planName, setPlanName] = useState('');

  useEffect(() => {
    let mounted = true;
    setPlanLoading(true);

    const run = async () => {
      try {
        const result = await fetchCurrentSubscriptionDetails?.(false);
        const storeState = useStore.getState();
        const name = getPlanName(
          result?.data?.package ||
            storeState.subscriptionDetails?.package ||
            storeState.currentPackage
        );
        if (!mounted) return;
        setPlanName(name);
        setAllowed(isPaidFoodCostingPlan(name));
      } catch {
        const storeState = useStore.getState();
        const name = getPlanName(
          storeState.subscriptionDetails?.package || storeState.currentPackage
        );
        if (!mounted) return;
        setPlanName(name);
        setAllowed(isPaidFoodCostingPlan(name));
      } finally {
        if (mounted) setPlanLoading(false);
      }
    };

    run();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (planLoading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <Spin size="large" />
      </div>
    );
  }

  if (!allowed) {
    return <DeliveryIntelligenceLiteUpgrade planName={planName || 'lite'} />;
  }

  return (
    <div className="p-2 md:p-4">
      <PageHeaderSection
        title="Delivery Intelligence"
        description="Are your third-party delivery sales adding profit or just volume?"
      />
      <DeliveryIntelligence
        onSetupMenu={() => navigate('/dashboard/food-costing')}
        onSetupDelivery={() => navigate('/dashboard/third-party-delivery')}
      />
    </div>
  );
};

export default DeliveryIntelligencePage;
