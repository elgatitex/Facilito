import { SantaMailbox } from "@/components/SantaMailbox";
import { Snowfall } from "@/components/Snowfall";

export default function Home() {
  return (
    <div className="relative flex-1 min-h-screen overflow-x-hidden">
      <Snowfall />
      <SantaMailbox />
    </div>
  );
}
