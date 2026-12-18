import GroupExperience from "../../GroupExperience";

export const metadata = { title: "共有グループ｜Hodoki", robots: { index: false, follow: false } };

export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <GroupExperience key={id} id={id} />;
}
