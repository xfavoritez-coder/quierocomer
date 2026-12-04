"use client";
import AdminAnalytics from "@/components/admin/pages/analyticsPage";
import { pickUi } from "@/components/v2/pick";
import ReportesV2 from "@/components/v2/reportes/Reportes";

function Page() {
  return <AdminAnalytics />;
}

export default pickUi(Page, ReportesV2);
