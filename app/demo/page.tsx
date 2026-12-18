import GroupExperience from "../GroupExperience";
import { exampleTrip } from "../../lib/sample";

export const metadata = { title: "3人の割り勘を試す｜Hodoki" };

export default async function DemoPage({
  searchParams,
}: {
  searchParams: Promise<{ cafe?: string }>;
}) {
  const { cafe } = await searchParams;
  return <GroupExperience sample={exampleTrip(cafe !== "all")} />;
}
