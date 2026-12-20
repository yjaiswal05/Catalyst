export function QuestionStem({ text }: { text: string }) {
  return <div className="text-sm leading-7 break-words whitespace-pre-wrap text-[#414356]">{text}</div>;
}

export function QuestionOptionContent({ label, text }: { label: string; text: string }) {
  return (
    <>
      <span className="mr-2 font-semibold text-[#484a60]">{label}.</span>
      <span className="whitespace-pre-wrap">{text}</span>
    </>
  );
}
