import Home from "./Home";

export default async function Page({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const query = await searchParams;
  return <Home creating={query.new === "1"} />;
}
