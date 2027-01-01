// School subjects as the DBE names them, with the spellings seen in titles. The database keeps the
// same list (a test compares the two). Longer names are tried first, and a matched name is taken out
// of the text before shorter ones are tried, so "Mathematical Literacy" never counts as "Mathematics".
export interface Subject { code: string; name: string; aliases: string[]; min: number; max: number }
const s = (code: string, name: string, min: number, max: number, ...aliases: string[]): Subject => ({ code, name, aliases, min, max })
export const SUBJECTS: Subject[] = [
  s('mathematics', 'Mathematics', 0, 12, 'maths', 'wiskunde'),
  s('mathematical_literacy', 'Mathematical Literacy', 10, 12, 'maths literacy', 'maths lit', 'wiskundige geletterdheid'),
  s('technical_mathematics', 'Technical Mathematics', 10, 12, 'tegniese wiskunde'),
  s('physical_sciences', 'Physical Sciences', 10, 12, 'physical science', 'fisiese wetenskappe'),
  s('technical_sciences', 'Technical Sciences', 10, 12, 'tegniese wetenskappe'),
  s('life_sciences', 'Life Sciences', 10, 12, 'lewenswetenskappe'),
  s('natural_sciences', 'Natural Sciences', 7, 9, 'natuurwetenskappe'),
  s('natural_sciences_technology', 'Natural Sciences and Technology', 4, 6, 'natuurwetenskappe en tegnologie'),
  s('agricultural_sciences', 'Agricultural Sciences', 10, 12, 'landbouwetenskappe'),
  s('accounting', 'Accounting', 10, 12, 'rekeningkunde'),
  s('business_studies', 'Business Studies', 10, 12, 'besigheidstudies'),
  s('economics', 'Economics', 10, 12, 'ekonomie'),
  s('economic_management_sciences', 'Economic and Management Sciences', 7, 9, 'ekonomiese en bestuurswetenskappe'),
  s('geography', 'Geography', 10, 12, 'geografie'),
  s('history', 'History', 10, 12, 'geskiedenis'),
  s('social_sciences', 'Social Sciences', 4, 9, 'sosiale wetenskappe'),
  s('technology', 'Technology', 7, 9, 'tegnologie'),
  s('life_orientation', 'Life Orientation', 7, 12, 'lewensorientering', 'lewensoriëntering'),
  s('life_skills', 'Life Skills', 0, 6, 'lewensvaardighede'),
  s('creative_arts', 'Creative Arts', 7, 9, 'skeppende kunste'),
  s('computer_applications_technology', 'Computer Applications Technology', 10, 12, 'rekenaartoepassingstegnologie'),
  s('information_technology', 'Information Technology', 10, 12, 'inligtingstegnologie'),
  s('engineering_graphics_design', 'Engineering Graphics and Design', 10, 12, 'ingenieursgrafika en -ontwerp', 'ingenieursgrafika en ontwerp'),
  s('tourism', 'Tourism', 10, 12, 'toerisme'),
  s('consumer_studies', 'Consumer Studies', 10, 12, 'verbruikerstudies'),
  s('hospitality_studies', 'Hospitality Studies', 10, 12, 'gasvryheidstudies'),
  s('english_home_language', 'English Home Language', 0, 12, 'english hl'),
  s('english_first_additional', 'English First Additional Language', 0, 12, 'english fal'),
  s('english_second_additional', 'English Second Additional Language', 0, 12, 'english sal'),
  s('afrikaans_home_language', 'Afrikaans Home Language', 0, 12, 'afrikaans hl', 'afrikaans huistaal'),
  s('afrikaans_first_additional', 'Afrikaans First Additional Language', 0, 12, 'afrikaans fal', 'afrikaans eerste addisionele taal'),
]
