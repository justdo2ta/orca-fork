/** 검색에 걸리지 않아도 저장 안 한 편집이 있는 섹션은 목록 끝에 남긴다. */
export function appendUnsavedSettingsSections<TSection extends { id: string }>(
  sections: readonly TSection[],
  sectionById: ReadonlyMap<string, TSection>,
  unsavedBySectionId: Readonly<Record<string, boolean>>
): TSection[] {
  const visible = [...sections]
  for (const [id, unsaved] of Object.entries(unsavedBySectionId)) {
    const section = sectionById.get(id)
    if (unsaved && section && !visible.some((item) => item.id === id)) {
      visible.push(section)
    }
  }
  return visible
}
