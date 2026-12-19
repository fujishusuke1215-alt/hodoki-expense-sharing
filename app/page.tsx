import Home from "./Home";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ new?: string; import?: string }>;
}) {
  const query = await searchParams;
  return <Home creating={query.new === "1"} importing={query.import === "walica"} />;
}
