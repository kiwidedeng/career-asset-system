import { Document, Font, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer'
import { ENABLE_PDF_NUMBER_BOLD } from '../../constants/pdfExportFlags'
import { getPersonalResumeSkillLines, normalizePersonalInfoFromStorage } from '../../utils/personalInfoStorage'
import { coreAchievementLinesToTexts } from '../../utils/resumeDraftCoreLines'
import { filterDisplayableCapabilityTags } from '../../utils/resumeCoreCapabilityAggregate'
import {
  companySectionHasAtomicBullets,
  sectionHasKeyWorkExperience,
  sectionHasProjectExperience,
} from '../../utils/resumeKeyWorkVisibility'
import notoSansSCRegular from '../../assets/fonts/NotoSansSC-Regular.woff'
import notoSansSCBold from '@fontsource/noto-sans-sc/files/noto-sans-sc-chinese-simplified-700-normal.woff'

type PersonalInfo = {
  name: string
  avatarBase64: string
  phone: string
  email: string
  intro: string
  toolSkills: string
  languageSkills: string
  professionalCerts: string
}

type Bullet = { id: string; atomicId: string; text: string }
type AbilityBlock = { id: string; title: string; sourceCapabilities: string[]; bullets: Bullet[] }
type CompanySection = {
  workId: string
  companyTitle: string
  timeText: string
  departmentPosition: string
  roleSummary: string
  displayType: '能力结构' | '项目结构' | '简单 bullet point'
  /** 支持 string[] 或 { id, text }[]（与简历编辑区 draft 一致） */
  coreAchievements?: unknown
  abilityBlocks: AbilityBlock[]
  bullets: Bullet[]
  projectBlocks: { id: string; title: string; sourceProjectKey?: string; bullets: Bullet[] }[]
}
type ResumeDraft = { sections: CompanySection[] }
type EducationExperience = {
  id: string
  schoolName: string
  degree: string
  major: string
  startTime: string
  endTime: string
  note: string
}

export type ResumePDFData = {
  personal?: Partial<PersonalInfo>
  selectedCapabilities?: string[]
  draft?: Partial<ResumeDraft>
  educations?: EducationExperience[]
}

Font.register({
  family: 'NotoSansSC',
  fonts: [
    { src: notoSansSCRegular, fontWeight: 'normal' },
    { src: notoSansSCBold, fontWeight: 'bold' },
  ],
})

const styles = StyleSheet.create({
  page: {
    paddingTop: 40,
    paddingRight: 40,
    paddingBottom: 40,
    paddingLeft: 40,
    fontFamily: 'NotoSansSC',
    fontSize: 10,
    lineHeight: 1.6,
  },
  header: { marginBottom: 2, width: '100%' },
  topLine: {
    position: 'relative',
    minHeight: 72,
    justifyContent: 'center',
    width: '100%',
  },
  photo: { width: 72, height: 72, objectFit: 'cover' },
  photoWrap: {
    position: 'absolute',
    right: 0,
    top: 0,
  },
  name: {
    fontSize: 18,
    marginBottom: 6,
    textAlign: 'center',
    fontWeight: 'bold',
    width: '100%',
    maxWidth: '100%',
    flexShrink: 1,
  },
  contact: {
    fontSize: 10,
    marginTop: 6,
    marginBottom: 4,
    flexDirection: 'row',
    justifyContent: 'flex-start',
    alignItems: 'flex-start',
    gap: 24,
    width: '100%',
  },
  intro: {
    marginTop: 2,
    marginBottom: 2,
    width: '100%',
    maxWidth: '100%',
    flexShrink: 1,
  },
  /** 模块间距（标题上一致留白）；标题→分割线 2pt、分割线→正文 2pt */
  sectionModule: { marginTop: 14, width: '100%' },
  sectionTitle: {
    fontSize: 13,
    marginBottom: 2,
    fontWeight: 'bold',
    maxWidth: '100%',
    flexShrink: 1,
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: '#000',
    marginBottom: 2,
  },
  sectionBodyTight: { marginTop: 0, width: '100%' },
  sectionBodyEdu: { marginTop: 0, width: '100%' },
  companyBlock: { marginTop: 10, flexShrink: 1, width: '100%' },
  companyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexShrink: 1,
    width: '100%',
  },
  companyName: {
    fontSize: 11,
    fontWeight: 'bold',
    flex: 1,
    flexShrink: 1,
    marginRight: 10,
    minWidth: 0,
    maxWidth: '100%',
  },
  time: { fontSize: 11, fontWeight: 'bold', flexShrink: 0 },
  /** 部门｜职位整行加粗 */
  position: {
    marginTop: 2,
    flexShrink: 1,
    width: '100%',
    maxWidth: '100%',
    fontWeight: 'bold',
  },
  summary: {
    textDecoration: 'underline',
    marginTop: 2,
    marginBottom: 6,
    flexShrink: 1,
    width: '100%',
    maxWidth: '100%',
  },
  blockTitle: {
    marginTop: 0,
    marginBottom: 0,
    fontWeight: 'bold',
    maxWidth: '100%',
    flexShrink: 1,
  },
  coreAchievementsWrap: { width: '100%', marginTop: 0 },
  /** 仅能力结构：与首块能力间距约 4–6pt */
  keyWorkTitle: {
    marginTop: 8,
    marginBottom: 5,
    fontWeight: 'bold',
    width: '100%',
    maxWidth: '100%',
    flexShrink: 1,
  },
  abilityBlock: { width: '100%' },
  abilityBlockGap: { marginTop: 10 },
  abilityTitle: {
    marginTop: 0,
    marginBottom: 0,
    fontWeight: 'bold',
    flexShrink: 1,
    width: '100%',
    maxWidth: '100%',
  },
  projectBlockWrap: { width: '100%' },
  bulletList: { marginTop: 0, width: '100%' },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    width: '100%',
    marginBottom: 4,
    flexShrink: 1,
  },
  bulletDot: { width: 12, flexShrink: 0 },
  bulletText: {
    flex: 1,
    flexShrink: 1,
    maxWidth: '100%',
    minWidth: 0,
  },
  educationItem: { marginTop: 6, flexShrink: 1, width: '100%' },
  educationMain: {
    flex: 1,
    flexShrink: 1,
    fontWeight: 'bold',
    marginRight: 10,
    minWidth: 0,
    maxWidth: '100%',
  },
  educationTime: { flexShrink: 0, fontWeight: 'bold' },
  educationNote: {
    marginTop: 2,
    flexShrink: 1,
    width: '100%',
    maxWidth: '100%',
  },
  /** 块状正文（整页宽换行）；勿用于联系方式同行 */
  paragraph: { width: '100%', maxWidth: '100%', flexShrink: 1 },
  /** 联系方式单行，不占满整行宽 */
  contactLine: { fontSize: 10, flexShrink: 0 },
})

const TextWithBoldNumbers = ({
  text,
  style,
  minPresenceAhead,
}: {
  text: string
  style?: any
  /** 轻量分页：标题后尽量保留少量空间再断页，不锁整块不换页 */
  minPresenceAhead?: number
}) => {
  const value = text || ''
  const presenceProps =
    minPresenceAhead != null ? { minPresenceAhead } : {}
  if (!ENABLE_PDF_NUMBER_BOLD) {
    return (
      <Text style={style} wrap {...presenceProps}>
        {value}
      </Text>
    )
  }
  const parts = value.split(/(\d+(?:[.,]\d+)?%?)/g)
  return (
    <Text style={style} {...presenceProps}>
      {parts.map((part, index) => (
        <Text key={`${part}-${index}`} style={/\d/.test(part) ? { fontWeight: 'bold' } : undefined}>
          {part}
        </Text>
      ))}
    </Text>
  )
}

/** 高风险（ENABLE_PDF_NUMBER_BOLD=true 时）：每条 bullet 可能拆成大量嵌套 Text，与经历条数相乘后主线程排版极重。 */
const BulletList = ({ items, topSpacing }: { items: string[]; topSpacing?: number }) => (
  <View style={[styles.bulletList, ...(topSpacing ? [{ marginTop: topSpacing }] : [])]}>
    {items.map((text, index) => (
      <View key={`${text}-${index}`} style={styles.bulletRow}>
        <Text style={styles.bulletDot}>•</Text>
        {ENABLE_PDF_NUMBER_BOLD ? (
          <TextWithBoldNumbers text={text} style={styles.bulletText} />
        ) : (
          <Text style={styles.bulletText} wrap>
            {text}
          </Text>
        )}
      </View>
    ))}
  </View>
)

const isValidBase64Image = (value: string) => /^data:image\/[a-zA-Z+.-]+;base64,/.test(value)

export function ResumePDFDocument({ data }: { data?: ResumePDFData }) {
  const personalRaw = data?.personal ?? {}
  const personalNorm = normalizePersonalInfoFromStorage(personalRaw)
  const selectedCapabilities = Array.isArray(data?.selectedCapabilities) ? data?.selectedCapabilities : []
  const resumeCoreCapabilityTags = filterDisplayableCapabilityTags(selectedCapabilities)
  const draftSections = Array.isArray(data?.draft?.sections) ? data?.draft?.sections : []
  const educationExperiences = Array.isArray(data?.educations) ? data?.educations : []

  const rawPhoto = typeof personalNorm.avatarBase64 === 'string' ? personalNorm.avatarBase64 : ''
  const resumePhoto = isValidBase64Image(rawPhoto) ? rawPhoto : ''
  const extraSkillLines = getPersonalResumeSkillLines(personalNorm)
  const showCapabilitySection = resumeCoreCapabilityTags.length > 0 || extraSkillLines.length > 0
  /** 中风险：每条 PDF 渲染排序一次，数据量通常很小。 */
  const sortedEducations = [...educationExperiences].sort((a, b) =>
    `${b.startTime}-${b.endTime}`.localeCompare(`${a.startTime}-${a.endTime}`),
  )

  return (
    <Document>
      <Page size="A4" style={styles.page} wrap>
        <View style={styles.header}>
          <View style={styles.topLine}>
            <TextWithBoldNumbers text={personalNorm.name || '姓名'} style={styles.name} />
            {resumePhoto ? (
              <View style={styles.photoWrap}>
                <Image src={resumePhoto} style={styles.photo} />
              </View>
            ) : null}
          </View>
          <View style={styles.contact}>
            <TextWithBoldNumbers text={`Phone：${personalNorm.phone || '-'}`} style={styles.contactLine} />
            <TextWithBoldNumbers text={`E-Mail：${personalNorm.email || '-'}`} style={styles.contactLine} />
          </View>
          {personalNorm.intro ? <TextWithBoldNumbers text={personalNorm.intro} style={styles.intro} /> : null}
        </View>

        {showCapabilitySection ? (
          <View style={styles.sectionModule}>
            <TextWithBoldNumbers text="能力标签" style={styles.sectionTitle} />
            <View style={styles.divider} />
            <View style={styles.sectionBodyTight}>
              {resumeCoreCapabilityTags.length > 0 ? (
                <TextWithBoldNumbers
                  text={`核心能力：${resumeCoreCapabilityTags.join(' ｜ ')}`}
                  style={styles.paragraph}
                />
              ) : null}
              {extraSkillLines.map((row) => (
                <TextWithBoldNumbers
                  key={row.label}
                  text={`${row.label}：${row.value}`}
                  style={styles.paragraph}
                />
              ))}
            </View>
          </View>
        ) : null}

        <View style={styles.sectionModule}>
          <TextWithBoldNumbers text="工作经历" style={styles.sectionTitle} />
          <View style={styles.divider} />
          {draftSections.map((s, index) => {
            const coreAchievementTexts = coreAchievementLinesToTexts(s?.coreAchievements)
            const abilityBlocks = Array.isArray(s?.abilityBlocks) ? s.abilityBlocks : []
            const projectBlocks = Array.isArray(s?.projectBlocks) ? s.projectBlocks : []
            const bullets = Array.isArray(s?.bullets) ? s.bullets : []
            const displayType = s?.displayType || '简单 bullet point'
            return (
            <View key={s?.workId || `work-${index}`} style={styles.companyBlock}>
              <View style={styles.companyRow}>
                <TextWithBoldNumbers
                  text={s?.companyTitle || ''}
                  style={styles.companyName}
                  minPresenceAhead={44}
                />
                <TextWithBoldNumbers text={s?.timeText || ''} style={styles.time} />
              </View>
              <TextWithBoldNumbers text={s?.departmentPosition || ''} style={styles.position} />
              {String(s?.roleSummary ?? '').trim() ? (
                <TextWithBoldNumbers text={s.roleSummary} style={styles.summary} />
              ) : null}

              {coreAchievementTexts.length > 0 ? (
                <View style={styles.coreAchievementsWrap}>
                  <TextWithBoldNumbers text="核心成果：" style={styles.blockTitle} />
                  <BulletList items={coreAchievementTexts} />
                </View>
              ) : null}

              {companySectionHasAtomicBullets(s) ? (
                <>
                  {sectionHasKeyWorkExperience(s) ? (
                    <>
                      <TextWithBoldNumbers text="关键工作：" style={styles.keyWorkTitle} />

                      {displayType === '能力结构'
                        ? abilityBlocks.map((b, bi) => (
                            <View key={b.id} style={bi > 0 ? [styles.abilityBlock, styles.abilityBlockGap] : styles.abilityBlock}>
                              <TextWithBoldNumbers
                                text={b.title || ''}
                                style={styles.abilityTitle}
                                minPresenceAhead={44}
                              />
                              <BulletList items={(Array.isArray(b.bullets) ? b.bullets : []).map((bl) => bl.text || '')} />
                            </View>
                          ))
                        : null}

                      {displayType !== '能力结构' ? (
                        <BulletList
                          items={bullets.map((bl) => bl.text || '')}
                          topSpacing={0}
                        />
                      ) : null}
                    </>
                  ) : null}

                  {sectionHasProjectExperience(s) ? (
                    <>
                      <TextWithBoldNumbers
                        text="项目经历："
                        style={
                          sectionHasKeyWorkExperience(s)
                            ? [styles.keyWorkTitle, { marginTop: 12 }]
                            : styles.keyWorkTitle
                        }
                      />
                      {projectBlocks.map((p, pi) => (
                        <View
                          key={p.id}
                          style={pi > 0 ? [styles.projectBlockWrap, styles.abilityBlockGap] : styles.projectBlockWrap}
                        >
                          <TextWithBoldNumbers
                            text={p.title || ''}
                            style={styles.abilityTitle}
                            minPresenceAhead={44}
                          />
                          <BulletList items={(Array.isArray(p.bullets) ? p.bullets : []).map((bl) => bl.text || '')} />
                        </View>
                      ))}
                    </>
                  ) : null}
                </>
              ) : null}
            </View>
          )})}
        </View>

        <View style={styles.sectionModule}>
          <TextWithBoldNumbers text="教育经历" style={styles.sectionTitle} />
          <View style={styles.divider} />
          <View style={styles.sectionBodyEdu}>
          {sortedEducations.map((e) => (
            <View key={e.id} style={styles.educationItem}>
              <View style={styles.companyRow}>
                <TextWithBoldNumbers text={`${e.schoolName} ${e.degree} ${e.major}`} style={styles.educationMain} />
                <TextWithBoldNumbers text={`${e.startTime} - ${e.endTime}`} style={styles.educationTime} />
              </View>
              {e.note ? <TextWithBoldNumbers text={e.note} style={styles.educationNote} /> : null}
            </View>
          ))}
          </View>
        </View>
      </Page>
    </Document>
  )
}

