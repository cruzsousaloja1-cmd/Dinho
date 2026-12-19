import {
  getApprovedReferencePlacesSync,
  loadApprovedReferencePlaces,
} from './missingPlacesLearningService';

export interface AddressSuggestion {
  id: string;
  label: string; // "Rua + Número - Bairro, Indaiatuba-SP"
  mainText: string; // "Rua, Número"
  secondaryText: string; // "Bairro, Indaiatuba - SP"
  placeName?: string; // Nome do lugar quando houver (ex: Hospital Dia, Polo Shopping)
  lat: number;
  lng: number;
  streetName?: string;
  streetNumber?: string;
  neighborhood?: string;
}

/**
 * Formata uma sugestão de endereço em até 2 linhas limpas, sem cortar:
 * - Se tiver nome do lugar: Linha 1 = nome do lugar; Linha 2 = rua/avenida, número - bairro
 * - Se não tiver: Linha 1 = rua/avenida, número; Linha 2 = bairro, Indaiatuba-SP
 */
export function getAddressSuggestionDisplay(suggestion: AddressSuggestion): {
  placeName: string | null;
  primaryLine: string;
  secondaryLine: string;
} {
  let detectedPlace = (suggestion.placeName || '').trim();

  if (!detectedPlace && suggestion.label) {
    const parenMatch = suggestion.label.match(/\(([^()]{2,})\)\s*$/);
    if (parenMatch && parenMatch[1]) {
      detectedPlace = parenMatch[1].trim();
    }
  }

  if (!detectedPlace && suggestion.secondaryText && suggestion.secondaryText.includes('•')) {
    const afterBullet = suggestion.secondaryText.split('•').slice(1).join('•').trim();
    if (afterBullet && afterBullet.length >= 2) {
      detectedPlace = afterBullet;
    }
  }

  const cleanStreet = (suggestion.streetName || '').trim();
  const cleanNumber = (suggestion.streetNumber || '').trim();
  const streetWithNumber =
    cleanStreet && cleanNumber
      ? `${cleanStreet}, ${cleanNumber}`
      : (suggestion.mainText || '').trim() ||
        (suggestion.label || '')
          .replace(/\s*\([^()]*\)\s*$/, '')
          .replace(/,\s*Indaiatuba\s*-?\s*SP\s*$/i, '')
          .trim();

  let cleanNeighborhood = (suggestion.neighborhood || '').trim();
  if (!cleanNeighborhood && suggestion.secondaryText) {
    cleanNeighborhood = suggestion.secondaryText
      .split('•')[0]
      .replace(/,?\s*Indaiatuba\s*-?\s*SP/i, '')
      .trim();
  }

  if (detectedPlace && streetWithNumber.toLowerCase().includes(detectedPlace.toLowerCase())) {
    detectedPlace = '';
  }

  if (detectedPlace) {
    return {
      placeName: detectedPlace,
      primaryLine: detectedPlace,
      secondaryLine: cleanNeighborhood
        ? `${streetWithNumber} - ${cleanNeighborhood}`
        : streetWithNumber,
    };
  }

  return {
    placeName: null,
    primaryLine: streetWithNumber,
    secondaryLine: cleanNeighborhood
      ? `${cleanNeighborhood}, Indaiatuba-SP`
      : (suggestion.secondaryText || 'Indaiatuba-SP').split('•')[0].trim(),
  };
}

/**
 * Banco de dados instantâneo de vias e endereços oficiais com NÚMERO e BAIRRO de Indaiatuba - SP
 */
export const POPULAR_DATABASE_LOCATIONS: AddressSuggestion[] = [
  {
    id: 'ind-trab-1',
    label: 'Av. dos Trabalhadores, 350 - Jardim América, Indaiatuba-SP',
    mainText: 'Av. dos Trabalhadores, 350',
    secondaryText: 'Jardim América, Indaiatuba - SP',
    streetName: 'Av. dos Trabalhadores',
    streetNumber: '350',
    neighborhood: 'Jardim América',
    lat: -23.0805,
    lng: -47.2050,
  },
  {
    id: 'ind-trab-2',
    label: 'Av. dos Trabalhadores, 1100 - Jardim Carlos Aldrovandi, Indaiatuba-SP',
    mainText: 'Av. dos Trabalhadores, 1100',
    secondaryText: 'Jardim Carlos Aldrovandi, Indaiatuba - SP',
    streetName: 'Av. dos Trabalhadores',
    streetNumber: '1100',
    neighborhood: 'Jardim Carlos Aldrovandi',
    lat: -23.0760,
    lng: -47.1990,
  },
  {
    id: 'ind-trab-3',
    label: 'Av. dos Trabalhadores, 2450 - Distrito Industrial, Indaiatuba-SP',
    mainText: 'Av. dos Trabalhadores, 2450',
    secondaryText: 'Distrito Industrial, Indaiatuba - SP',
    streetName: 'Av. dos Trabalhadores',
    streetNumber: '2450',
    neighborhood: 'Distrito Industrial',
    lat: -23.0710,
    lng: -47.1920,
  },
  {
    id: 'ind-pres-1',
    label: 'Av. Presidente Vargas, 1180 - Centro, Indaiatuba-SP',
    mainText: 'Av. Presidente Vargas, 1180',
    secondaryText: 'Centro, Indaiatuba - SP • Corredor Gastronômico',
    streetName: 'Av. Presidente Vargas',
    streetNumber: '1180',
    neighborhood: 'Centro',
    lat: -23.0842,
    lng: -47.2118,
  },
  {
    id: 'ind-pres-2',
    label: 'Av. Presidente Vargas, 720 - Cidade Nova, Indaiatuba-SP',
    mainText: 'Av. Presidente Vargas, 720',
    secondaryText: 'Cidade Nova, Indaiatuba - SP',
    streetName: 'Av. Presidente Vargas',
    streetNumber: '720',
    neighborhood: 'Cidade Nova',
    lat: -23.0865,
    lng: -47.2135,
  },
  {
    id: 'ind-quinze-1',
    label: 'Rua 15 de Novembro, 840 - Centro, Indaiatuba-SP',
    mainText: 'Rua 15 de Novembro, 840',
    secondaryText: 'Centro, Indaiatuba - SP • Próximo à Praça Dom Pedro II',
    streetName: 'Rua 15 de Novembro',
    streetNumber: '840',
    neighborhood: 'Centro',
    lat: -23.0890,
    lng: -47.2160,
  },
  {
    id: 'ind-quinze-2',
    label: 'Rua 15 de Novembro, 420 - Centro, Indaiatuba-SP',
    mainText: 'Rua 15 de Novembro, 420',
    secondaryText: 'Centro Histórico, Indaiatuba - SP',
    streetName: 'Rua 15 de Novembro',
    streetNumber: '420',
    neighborhood: 'Centro',
    lat: -23.0903,
    lng: -47.2180,
  },
  {
    id: 'ind-parque-1',
    label: 'Av. Eng. Fábio Roberto Barnabé, 2800 - Parque Ecológico, Indaiatuba-SP',
    mainText: 'Av. Eng. Fábio Roberto Barnabé, 2800',
    secondaryText: 'Parque Ecológico, Indaiatuba - SP • Portão Principal',
    placeName: 'Parque Ecológico - Portão Principal',
    streetName: 'Av. Eng. Fábio Roberto Barnabé',
    streetNumber: '2800',
    neighborhood: 'Parque Ecológico',
    lat: -23.0955,
    lng: -47.2250,
  },
  {
    id: 'ind-parque-2',
    label: 'Av. Eng. Fábio Roberto Barnabé, 1450 - Jardim Esplanada, Indaiatuba-SP',
    mainText: 'Av. Eng. Fábio Roberto Barnabé, 1450',
    secondaryText: 'Jardim Esplanada, Indaiatuba - SP',
    streetName: 'Av. Eng. Fábio Roberto Barnabé',
    streetNumber: '1450',
    neighborhood: 'Jardim Esplanada',
    lat: -23.0920,
    lng: -47.2205,
  },
  {
    id: 'ind-morada-1',
    label: 'Rua Ário Barnabé, 850 - Jardim Morada do Sol, Indaiatuba-SP',
    mainText: 'Rua Ário Barnabé, 850',
    secondaryText: 'Jardim Morada do Sol, Indaiatuba - SP • Centro Comercial',
    placeName: 'Centro Comercial Morada do Sol',
    streetName: 'Rua Ário Barnabé',
    streetNumber: '850',
    neighborhood: 'Jardim Morada do Sol',
    lat: -23.1180,
    lng: -47.2380,
  },
  {
    id: 'ind-morada-2',
    label: 'Rua Silvio Candello, 1200 - Jardim Morada do Sol, Indaiatuba-SP',
    mainText: 'Rua Silvio Candello, 1200',
    secondaryText: 'Jardim Morada do Sol, Indaiatuba - SP',
    streetName: 'Rua Silvio Candello',
    streetNumber: '1200',
    neighborhood: 'Jardim Morada do Sol',
    lat: -23.1140,
    lng: -47.2360,
  },
  {
    id: 'ind-polo-1',
    label: 'Alameda Filtros Mann, 670 - Jardim Tropical, Indaiatuba-SP (Polo Shopping)',
    mainText: 'Alameda Filtros Mann, 670',
    secondaryText: 'Jardim Tropical, Indaiatuba - SP • Polo Shopping Indaiatuba',
    placeName: 'Polo Shopping Indaiatuba',
    streetName: 'Alameda Filtros Mann',
    streetNumber: '670',
    neighborhood: 'Jardim Tropical',
    lat: -23.0682,
    lng: -47.2024,
  },
  {
    id: 'ind-haoc-1',
    label: 'Av. Francisco de Paula Leite, 399 - Jardim Santa Cruz, Indaiatuba-SP (Hospital Augusto de Oliveira Camargo / HAOC)',
    mainText: 'Av. Francisco de Paula Leite, 399',
    secondaryText: 'Jardim Santa Cruz, Indaiatuba - SP • Hospital Augusto de Oliveira Camargo / HAOC',
    placeName: 'Hospital Augusto de Oliveira Camargo / HAOC',
    streetName: 'Av. Francisco de Paula Leite',
    streetNumber: '399',
    neighborhood: 'Jardim Santa Cruz',
    lat: -23.0890,
    lng: -47.2135,
  },
  {
    id: 'ind-upa-1',
    label: 'Av. Eng. Fábio Roberto Barnabé, 6020 - Jardim Morada do Sol, Indaiatuba-SP (UPA Indaiatuba)',
    mainText: 'Av. Eng. Fábio Roberto Barnabé, 6020',
    secondaryText: 'Jardim Morada do Sol, Indaiatuba - SP • UPA Indaiatuba • Hospital',
    placeName: 'UPA Indaiatuba',
    streetName: 'Av. Eng. Fábio Roberto Barnabé',
    streetNumber: '6020',
    neighborhood: 'Jardim Morada do Sol',
    lat: -23.1165,
    lng: -47.2395,
  },
  {
    id: 'ind-santa-ignes-1',
    label: 'Av. Presidente Vargas, 1591 - Cidade Nova, Indaiatuba-SP (Hospital Santa Ignês)',
    mainText: 'Av. Presidente Vargas, 1591',
    secondaryText: 'Cidade Nova, Indaiatuba - SP • Hospital Santa Ignês • Santa Inês',
    placeName: 'Hospital Santa Ignês',
    streetName: 'Av. Presidente Vargas',
    streetNumber: '1591',
    neighborhood: 'Cidade Nova',
    lat: -23.0845,
    lng: -47.2001,
  },
  {
    id: 'ind-day-hospital-1',
    label: 'Av. Fábio Ferraz Bicudo, 293 - Jardim Esplanada, Indaiatuba-SP (Indaiatuba Day Hospital)',
    mainText: 'Av. Fábio Ferraz Bicudo, 293',
    secondaryText: 'Jardim Esplanada, Indaiatuba - SP • Indaiatuba Day Hospital',
    placeName: 'Indaiatuba Day Hospital',
    streetName: 'Av. Fábio Ferraz Bicudo',
    streetNumber: '293',
    neighborhood: 'Jardim Esplanada',
    lat: -23.08633,
    lng: -47.23662,
  },
  {
    id: 'ind-hospital-dia-1',
    label: 'Av. Visconde de Indaiatuba, 199 - Vila Vitória, Indaiatuba-SP (Hospital Dia)',
    mainText: 'Av. Visconde de Indaiatuba, 199',
    secondaryText: 'Vila Vitória, Indaiatuba - SP • Hospital Dia',
    placeName: 'Hospital Dia',
    streetName: 'Av. Visconde de Indaiatuba',
    streetNumber: '199',
    neighborhood: 'Vila Vitória',
    lat: -23.0912,
    lng: -47.2065,
  },
  {
    id: 'ind-mcdonalds-jaragua-1',
    label: "Rua Quinze de Novembro, 1200 - Centro, Indaiatuba-SP (McDonald's Shopping Jaraguá)",
    mainText: 'Rua Quinze de Novembro, 1200',
    secondaryText: "Centro, Indaiatuba - SP • McDonald's Shopping Jaraguá • Méqui",
    placeName: "McDonald's Shopping Jaraguá",
    streetName: 'Rua Quinze de Novembro',
    streetNumber: '1200',
    neighborhood: 'Centro',
    lat: -23.0872,
    lng: -47.2143,
  },
  {
    id: 'ind-mcdonalds-polo-1',
    label: "Alameda Filtros Mann, 670 - Jardim Tropical, Indaiatuba-SP (McDonald's Polo Shopping)",
    mainText: 'Alameda Filtros Mann, 670',
    secondaryText: "Jardim Tropical, Indaiatuba - SP • McDonald's Polo Shopping • Méqui",
    placeName: "McDonald's Polo Shopping",
    streetName: 'Alameda Filtros Mann',
    streetNumber: '670',
    neighborhood: 'Jardim Tropical',
    lat: -23.0682,
    lng: -47.2024,
  },
  {
    id: 'ind-burger-king-polo-1',
    label: 'Alameda Filtros Mann, 670 - Jardim Tropical, Indaiatuba-SP (Burger King Polo Shopping)',
    mainText: 'Alameda Filtros Mann, 670',
    secondaryText: 'Jardim Tropical, Indaiatuba - SP • Burger King Polo Shopping',
    placeName: 'Burger King Polo Shopping',
    streetName: 'Alameda Filtros Mann',
    streetNumber: '670',
    neighborhood: 'Jardim Tropical',
    lat: -23.0682,
    lng: -47.2024,
  },
  {
    id: 'ind-burger-king-jaragua-1',
    label: 'Rua Quinze de Novembro, 1200 - Centro, Indaiatuba-SP (Burger King Shopping Jaraguá)',
    mainText: 'Rua Quinze de Novembro, 1200',
    secondaryText: 'Centro, Indaiatuba - SP • Burger King Shopping Jaraguá',
    placeName: 'Burger King Shopping Jaraguá',
    streetName: 'Rua Quinze de Novembro',
    streetNumber: '1200',
    neighborhood: 'Centro',
    lat: -23.0872,
    lng: -47.2143,
  },
  {
    id: 'ind-burger-king-parque-1',
    label: 'Av. Eng. Fábio Roberto Barnabé, 1517 - Jardim Tancredo Neves, Indaiatuba-SP (Burger King Parque Ecológico)',
    mainText: 'Av. Eng. Fábio Roberto Barnabé, 1517',
    secondaryText: 'Jardim Tancredo Neves, Indaiatuba - SP • Burger King Parque Ecológico',
    placeName: 'Burger King Parque Ecológico',
    streetName: 'Av. Eng. Fábio Roberto Barnabé',
    streetNumber: '1517',
    neighborhood: 'Jardim Tancredo Neves',
    lat: -23.0975,
    lng: -47.2185,
  },
  {
    id: 'ind-casarao-cafe-1',
    label: 'Av. Coronel Antônio Estanislau do Amaral, 1771 - Jardim Juliana, Indaiatuba-SP (Casarão Café Colonial)',
    mainText: 'Av. Coronel Antônio Estanislau do Amaral, 1771',
    secondaryText: 'Jardim Juliana, Indaiatuba - SP • Casarão Café Colonial',
    placeName: 'Casarão Café Colonial',
    streetName: 'Av. Coronel Antônio Estanislau do Amaral',
    streetNumber: '1771',
    neighborhood: 'Jardim Juliana',
    lat: -23.08009,
    lng: -47.18099,
  },
  {
    id: 'ind-bar-do-bode-1',
    label: 'Av. Higienópolis, 421 - Jardim Paulista II, Indaiatuba-SP (Bar do Bode)',
    mainText: 'Av. Higienópolis, 421',
    secondaryText: 'Jardim Paulista II, Indaiatuba - SP • Bar do Bode',
    placeName: 'Bar do Bode',
    streetName: 'Av. Higienópolis',
    streetNumber: '421',
    neighborhood: 'Jardim Paulista II',
    lat: -23.0945,
    lng: -47.1645,
  },
  {
    id: 'ind-bar-do-pezao-1',
    label: 'Av. Presidente Kennedy, 1569 - Cidade Nova, Indaiatuba-SP (Bar do Pezão / Pezão Bar)',
    mainText: 'Av. Presidente Kennedy, 1569',
    secondaryText: 'Cidade Nova, Indaiatuba - SP • Bar do Pezão • Pezão Bar',
    placeName: 'Bar do Pezão / Pezão Bar',
    streetName: 'Av. Presidente Kennedy',
    streetNumber: '1569',
    neighborhood: 'Cidade Nova',
    lat: -23.0815,
    lng: -47.2015,
  },
  {
    id: 'ind-ze-ferreira-1',
    label: 'Rua Dr. Oswaldo Cruz, 11 - Jardim Rossignatti, Indaiatuba-SP (Restaurante Zé Ferreira / Bar do Zé Ferreira)',
    mainText: 'Rua Dr. Oswaldo Cruz, 11',
    secondaryText: 'Jardim Rossignatti, Indaiatuba - SP • Restaurante Zé Ferreira • Bar do Zé Ferreira',
    placeName: 'Restaurante Zé Ferreira / Bar do Zé Ferreira',
    streetName: 'Rua Dr. Oswaldo Cruz',
    streetNumber: '11',
    neighborhood: 'Jardim Rossignatti',
    lat: -23.0901,
    lng: -47.2182,
  },
  {
    id: 'ind-clube9-1',
    label: 'Av. Presidente Vargas, 2000 - Vila Homero, Indaiatuba-SP (Clube 9 de Julho)',
    mainText: 'Av. Presidente Vargas, 2000',
    secondaryText: 'Vila Homero, Indaiatuba - SP • Clube 9 de Julho • Clube 9 • Nove de Julho',
    placeName: 'Clube 9 de Julho',
    streetName: 'Av. Presidente Vargas',
    streetNumber: '2000',
    neighborhood: 'Vila Homero',
    lat: -23.0802,
    lng: -47.2089,
  },
  {
    id: 'ind-indaiatuba-clube-1',
    label: 'Rua Dr. Oswaldo Cruz, 40 - Jardim Rossignatti, Indaiatuba-SP (Indaiatuba Clube)',
    mainText: 'Rua Dr. Oswaldo Cruz, 40',
    secondaryText: 'Jardim Rossignatti, Indaiatuba - SP • Indaiatuba Clube',
    placeName: 'Indaiatuba Clube',
    streetName: 'Rua Dr. Oswaldo Cruz',
    streetNumber: '40',
    neighborhood: 'Jardim Rossignatti',
    lat: -23.0903,
    lng: -47.2185,
  },
  {
    id: 'ind-praca-matriz-1',
    label: 'Praça Prudente de Moraes, s/n - Centro, Indaiatuba-SP (Praça do Centro / Igreja Matriz)',
    mainText: 'Praça Prudente de Moraes, s/n',
    secondaryText: 'Centro, Indaiatuba - SP • Praça do Centro • Praça da Matriz • Igreja Matriz',
    placeName: 'Praça do Centro / Praça Prudente de Moraes / Igreja Matriz',
    streetName: 'Praça Prudente de Moraes',
    streetNumber: 's/n',
    neighborhood: 'Centro',
    lat: -23.0880,
    lng: -47.2170,
  },
  {
    id: 'ind-bb-centro-1',
    label: 'Rua Bernardino de Campos, 555 - Centro, Indaiatuba-SP (Banco do Brasil Centro)',
    mainText: 'Rua Bernardino de Campos, 555',
    secondaryText: 'Centro, Indaiatuba - SP • Banco do Brasil Centro • Banco',
    placeName: 'Banco do Brasil Centro',
    streetName: 'Rua Bernardino de Campos',
    streetNumber: '555',
    neighborhood: 'Centro',
    lat: -23.0911,
    lng: -47.2144,
  },
  {
    id: 'ind-bb-estilo-1',
    label: 'Rua Cerqueira César, 733 - Centro, Indaiatuba-SP (Banco do Brasil Estilo)',
    mainText: 'Rua Cerqueira César, 733',
    secondaryText: 'Centro, Indaiatuba - SP • Banco do Brasil Estilo • Banco',
    placeName: 'Banco do Brasil Estilo',
    streetName: 'Rua Cerqueira César',
    streetNumber: '733',
    neighborhood: 'Centro',
    lat: -23.0888,
    lng: -47.2159,
  },
  {
    id: 'ind-itau-centro-1',
    label: 'Rua Candelária, 771 - Centro, Indaiatuba-SP (Itaú Centro)',
    mainText: 'Rua Candelária, 771',
    secondaryText: 'Centro, Indaiatuba - SP • Itaú Centro • Banco',
    placeName: 'Itaú Centro',
    streetName: 'Rua Candelária',
    streetNumber: '771',
    neighborhood: 'Centro',
    lat: -23.0869,
    lng: -47.2162,
  },
  {
    id: 'ind-itau-ario-barnabe-1',
    label: 'Av. Ário Barnabé, 1499, Indaiatuba-SP (Itaú Av. Ário Barnabé)',
    mainText: 'Av. Ário Barnabé, 1499',
    secondaryText: 'Indaiatuba - SP • Itaú • Banco Itaú • Banco',
    placeName: 'Itaú Av. Ário Barnabé',
    streetName: 'Av. Ário Barnabé',
    streetNumber: '1499',
    neighborhood: '',
    lat: -23.1055,
    lng: -47.2248,
  },
  {
    id: 'ind-caixa-centro-1',
    label: 'Rua Candelária, 555 - Centro, Indaiatuba-SP (Caixa Econômica Federal Centro)',
    mainText: 'Rua Candelária, 555',
    secondaryText: 'Centro, Indaiatuba - SP • Caixa Econômica Federal Centro • Caixa • Banco',
    placeName: 'Caixa Econômica Federal Centro',
    streetName: 'Rua Candelária',
    streetNumber: '555',
    neighborhood: 'Centro',
    lat: -23.0875,
    lng: -47.2158,
  },
  {
    id: 'ind-bradesco-centro-1',
    label: 'Praça Prudente de Moraes, 49 - Centro, Indaiatuba-SP (Bradesco Centro)',
    mainText: 'Praça Prudente de Moraes, 49',
    secondaryText: 'Centro, Indaiatuba - SP • Bradesco • Banco Bradesco • Banco',
    placeName: 'Bradesco Centro',
    streetName: 'Praça Prudente de Moraes',
    streetNumber: '49',
    neighborhood: 'Centro',
    lat: -23.0882,
    lng: -47.2169,
  },
  {
    id: 'ind-bradesco-prime-centro-1',
    label: 'Rua Candelária, 715 - Centro, Indaiatuba-SP (Bradesco Prime Centro)',
    mainText: 'Rua Candelária, 715',
    secondaryText: 'Centro, Indaiatuba - SP • Bradesco Prime • Banco Bradesco • Banco',
    placeName: 'Bradesco Prime Centro',
    streetName: 'Rua Candelária',
    streetNumber: '715',
    neighborhood: 'Centro',
    lat: -23.0871,
    lng: -47.2161,
  },
  {
    id: 'ind-bradesco-francisco-paula-leite-1',
    label: 'Av. Francisco de Paula Leite, 1719, Indaiatuba-SP (Bradesco Av. Francisco de Paula Leite)',
    mainText: 'Av. Francisco de Paula Leite, 1719',
    secondaryText: 'Indaiatuba - SP • Bradesco • Banco Bradesco • Banco',
    placeName: 'Bradesco Av. Francisco de Paula Leite',
    streetName: 'Av. Francisco de Paula Leite',
    streetNumber: '1719',
    neighborhood: '',
    lat: -23.0958,
    lng: -47.2244,
  },
  {
    id: 'ind-bradesco-ario-barnabe-1',
    label: 'Av. Ário Barnabé, 1448, Indaiatuba-SP (Bradesco Av. Ário Barnabé)',
    mainText: 'Av. Ário Barnabé, 1448',
    secondaryText: 'Indaiatuba - SP • Bradesco • Banco Bradesco • Banco',
    placeName: 'Bradesco Av. Ário Barnabé',
    streetName: 'Av. Ário Barnabé',
    streetNumber: '1448',
    neighborhood: '',
    lat: -23.1052,
    lng: -47.2242,
  },
  {
    id: 'ind-adega-alemao-1',
    label: 'Rua Darcy Possan, 222 - Parque Barnabé, Indaiatuba-SP (Adega do Alemão)',
    mainText: 'Rua Darcy Possan, 222',
    secondaryText: 'Parque Barnabé, Indaiatuba - SP • Adega do Alemão • Adega',
    placeName: 'Adega do Alemão',
    streetName: 'Rua Darcy Possan',
    streetNumber: '222',
    neighborhood: 'Parque Barnabé',
    lat: -23.0812,
    lng: -47.2341,
  },
  {
    id: 'ind-rodov-1',
    label: 'Rua Alberto Santos Dumont, 400 - Jardim Belo Horizonte, Indaiatuba-SP (Rodoviária)',
    mainText: 'Rua Alberto Santos Dumont, 400',
    secondaryText: 'Jardim Belo Horizonte, Indaiatuba - SP • Terminal Rodoviário',
    placeName: 'Terminal Rodoviário',
    streetName: 'Rua Alberto Santos Dumont',
    streetNumber: '400',
    neighborhood: 'Jardim Belo Horizonte',
    lat: -23.0760,
    lng: -47.2070,
  },
  {
    id: 'ind-candelaria-1',
    label: 'Rua Candelária, 510 - Centro, Indaiatuba-SP',
    mainText: 'Rua Candelária, 510',
    secondaryText: 'Centro, Indaiatuba - SP • Igreja Matriz',
    placeName: 'Igreja Matriz',
    streetName: 'Rua Candelária',
    streetNumber: '510',
    neighborhood: 'Centro',
    lat: -23.0880,
    lng: -47.2170,
  },
  {
    id: 'ind-itaici-1',
    label: 'Av. Cel. Antônio Estanislau do Amaral, 980 - Itaici, Indaiatuba-SP',
    mainText: 'Av. Cel. Antônio Estanislau do Amaral, 980',
    secondaryText: 'Itaici, Indaiatuba - SP',
    streetName: 'Av. Cel. Antônio Estanislau do Amaral',
    streetNumber: '980',
    neighborhood: 'Itaici',
    lat: -23.1120,
    lng: -47.1850,
  },
];

/**
 * Verifica se um endereço contém um número de imóvel válido
 */
export function hasAddressNumber(address: string): boolean {
  if (!address) return false;
  // Procura por sequências numéricas de 1 a 5 dígitos
  return /\b\d{1,5}\b/.test(address);
}

/**
 * Extrai o número do endereço (se houver)
 */
export function extractAddressNumber(address: string): string | null {
  if (!address) return null;
  const match = address.match(/\b\d{1,5}\b/);
  return match ? match[0] : null;
}

/**
 * Realiza busca automática com geolocalização e autocompletar em tempo real
 * filtrada EXCLUSIVAMENTE para Indaiatuba-SP usando Nominatim OpenStreetMap Search
 */
export async function searchAddressAutocomplete(query: string): Promise<AddressSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const lowerQuery = trimmed.toLowerCase();
  const queryNumber = extractAddressNumber(trimmed);

  // 1. Filtra primeiro no banco local enriquecido de Indaiatuba + lugares aprovados pelo ADM (sem diferenciar acentos/apóstrofos)
  await loadApprovedReferencePlaces();
  const approvedSuggestions: AddressSuggestion[] = getApprovedReferencePlacesSync().map((p) => {
    const cleanNeighborhood = (p.neighborhood || '').trim();
    const label = cleanNeighborhood
      ? `${p.street}, ${p.number} - ${cleanNeighborhood}, Indaiatuba-SP (${p.placeName})`
      : `${p.street}, ${p.number}, Indaiatuba-SP (${p.placeName})`;
    const secondaryPrefix = cleanNeighborhood
      ? `${cleanNeighborhood}, Indaiatuba - SP`
      : 'Indaiatuba - SP';
    return {
      id: p.id,
      label,
      mainText: `${p.street}, ${p.number}`,
      secondaryText: `${secondaryPrefix} • ${p.placeName} ${p.searchTerm !== p.placeName ? `• ${p.searchTerm}` : ''}`.trim(),
      placeName: p.placeName,
      streetName: p.street,
      streetNumber: p.number,
      neighborhood: cleanNeighborhood,
      lat: p.lat,
      lng: p.lng,
    };
  });

  const normQuery = normalizeTextKey(lowerQuery).replace(/['’]/g, '');
  const localMatches = [...approvedSuggestions, ...POPULAR_DATABASE_LOCATIONS].filter((loc) => {
    const haystack = normalizeTextKey(
      `${loc.label} ${loc.mainText} ${loc.secondaryText} ${loc.placeName || ''} ${loc.streetName || ''}`
    ).replace(/['’]/g, '');
    return haystack.includes(normQuery);
  });

  // 2. Consulta Nominatim Search com filtro estrito de Indaiatuba:
  // url: https://nominatim.openstreetmap.org/search?format=json&q={texto}&addressdetails=1&limit=5&city=Indaiatuba
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);

    const nominatimUrl = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
      trimmed
    )}&addressdetails=1&limit=5&city=Indaiatuba&countrycodes=br`;

    const res = await fetch(nominatimUrl, {
      signal: controller.signal,
      headers: {
        'Accept-Language': 'pt-BR,pt;q=0.9',
      },
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        const remoteResults: AddressSuggestion[] = [];

        data.forEach((item: any, idx: number) => {
          const addr = item.address || {};
          const road = addr.road || addr.pedestrian || addr.suburb || item.name || 'Rua';
          const rawNeighborhood =
            addr.suburb || addr.neighbourhood || addr.quarter || addr.city_district || 'Centro';
          const neighborhood = correctNeighborhoodForIndaiatubaStreet(road, rawNeighborhood);
          
          // Se a API não tiver o número exato, usa o número que o usuário digitou ou números práticos da via
          const houseNumber =
            addr.house_number || queryNumber || '100';

          const rawItemName = typeof item.name === 'string' ? item.name.trim() : '';
          const placeName =
            rawItemName &&
            rawItemName.toLowerCase() !== road.toLowerCase() &&
            rawItemName.toLowerCase() !== rawNeighborhood.toLowerCase() &&
            rawItemName.toLowerCase() !== 'indaiatuba'
              ? rawItemName
              : undefined;

          const fullLabel = placeName
            ? `${road}, ${houseNumber} - ${neighborhood}, Indaiatuba-SP (${placeName})`
            : `${road}, ${houseNumber} - ${neighborhood}, Indaiatuba-SP`;
          const mainText = `${road}, ${houseNumber}`;
          const secondaryText = placeName
            ? `${neighborhood}, Indaiatuba - SP • ${placeName}`
            : `${neighborhood}, Indaiatuba - SP`;

          remoteResults.push({
            id: `remote-ind-${item.osm_id || idx}-${Date.now()}`,
            label: fullLabel,
            mainText,
            secondaryText,
            placeName,
            streetName: road,
            streetNumber: houseNumber,
            neighborhood,
            lat: parseFloat(item.lat),
            lng: parseFloat(item.lon),
          });

          // Se o usuário buscou uma avenida sem número especificado, cria variações numéricas úteis
          if (!queryNumber && !addr.house_number && remoteResults.length < 5) {
            remoteResults.push({
              id: `remote-ind-alt1-${idx}`,
              label: `${road}, 350 - ${neighborhood}, Indaiatuba-SP`,
              mainText: `${road}, 350`,
              secondaryText: `${neighborhood}, Indaiatuba - SP`,
              streetName: road,
              streetNumber: '350',
              neighborhood,
              lat: parseFloat(item.lat) + 0.001,
              lng: parseFloat(item.lon) + 0.001,
            });
            remoteResults.push({
              id: `remote-ind-alt2-${idx}`,
              label: `${road}, 850 - ${neighborhood}, Indaiatuba-SP`,
              mainText: `${road}, 850`,
              secondaryText: `${neighborhood}, Indaiatuba - SP`,
              streetName: road,
              streetNumber: '850',
              neighborhood,
              lat: parseFloat(item.lat) - 0.0015,
              lng: parseFloat(item.lon) - 0.0015,
            });
          }
        });

        // Mescla com locais conhecidos
        const combined = [...remoteResults];
        localMatches.forEach((loc) => {
          if (!combined.some((c) => c.label.toLowerCase() === loc.label.toLowerCase())) {
            combined.push(loc);
          }
        });
        return combined.slice(0, 6);
      }
    }
  } catch {
    // Fallback gracioso para localMatches
  }

  // 3. Se houver matches locais, retorna-os
  if (localMatches.length > 0) {
    return localMatches.slice(0, 6);
  }

  // 4. Fallback com o texto digitado pelo usuário formatado em Indaiatuba-SP
  const fallbackNum = queryNumber || '100';
  return [
    {
      id: `custom-ind-1`,
      label: `${trimmed}, ${fallbackNum} - Centro, Indaiatuba-SP`,
      mainText: `${trimmed}, ${fallbackNum}`,
      secondaryText: 'Indaiatuba - SP',
      streetName: trimmed,
      streetNumber: fallbackNum,
      neighborhood: 'Centro',
      lat: -23.0903 + (Math.random() - 0.5) * 0.02,
      lng: -47.2180 + (Math.random() - 0.5) * 0.02,
    },
  ];
}

/**
 * Calcula distância real aproximada em km entre dois pontos no mapa
 */
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Raio da Terra em km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const straightDistance = R * c;

  // Fator de rota urbana em ruas e avenidas de Indaiatuba
  const roadDistance = straightDistance * 1.25;

  return Math.max(Number(roadDistance.toFixed(1)), 1.2);
}

/**
 * Verifica se as coordenadas estão dentro da região de Indaiatuba - SP
 */
export function isCoordsWithinIndaiatuba(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= -23.225 && lat <= -22.985 && lng >= -47.345 && lng <= -47.105;
}

export const GPS_MANUAL_FALLBACK_MESSAGE =
  'Libere a localização precisa do Chrome e toque em Meu GPS de novo.';

export const GPS_CHROME_PRECISE_RETRY_MESSAGE =
  'Libere a localização precisa do Chrome e toque em Meu GPS de novo.';

export const GPS_PERMISSION_DENIED_MESSAGE =
  'Permissão de localização negada. Libere a localização precisa do Chrome e toque em Meu GPS de novo.';

const GPS_PERMISSION_OR_CITY_ERROR = GPS_CHROME_PRECISE_RETRY_MESSAGE;

const LEGACY_GPS_LOCATION_STORAGE_KEY = 'race_last_gps_location';
const STREET_OVERRIDES_STORAGE_KEY = 'race_saved_street_overrides_v1';

export function clearSavedPickupGpsStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(LEGACY_GPS_LOCATION_STORAGE_KEY);
    localStorage.removeItem(STREET_OVERRIDES_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

interface MedianBridgeWindow {
  __MEDIAN_GEOLOCATION_READY__?: boolean;
  __MEDIAN_GEOLOCATION_CALLBACKS__?: Array<() => void>;
  median_geolocation_ready?: () => void;
  gonative_geolocation_ready?: () => void;
  median?: {
    app?: { openAppSettings?: () => void };
    android?: {
      geoLocation?: {
        promptAndroidLocationServices?: () => unknown;
        promptLocationServices?: () => unknown;
        startWatchingLocation?: () => unknown;
        isLocationServicesEnabled?: () => Promise<boolean> | boolean;
      };
    };
    permissions?: {
      request?: (perms: string[] | Record<string, unknown>) => unknown;
      status?: (perms: string[]) => unknown;
    };
  };
  gonative?: {
    app?: { openAppSettings?: () => void };
    android?: {
      geoLocation?: {
        promptAndroidLocationServices?: () => unknown;
        promptLocationServices?: () => unknown;
        startWatchingLocation?: () => unknown;
        isLocationServicesEnabled?: () => Promise<boolean> | boolean;
      };
    };
    permissions?: {
      request?: (perms: string[] | Record<string, unknown>) => unknown;
      status?: (perms: string[]) => unknown;
    };
  };
}

function getMedianBridgeWindow(): MedianBridgeWindow | null {
  if (typeof window === 'undefined') return null;
  return window as unknown as MedianBridgeWindow;
}

export function isMedianWebView(): boolean {
  const win = getMedianBridgeWindow();
  if (!win) return false;
  if (win.median || win.gonative) return true;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  return /median|gonative/i.test(ua);
}

/**
 * Aguarda o callback oficial do Median `median_geolocation_ready()` quando rodando no APK do Median.
 * Se já disparou no carregamento da página, resolve imediatamente.
 */
export function waitForMedianGeolocationReady(maxWaitMs = 3000): Promise<boolean> {
  const win = getMedianBridgeWindow();
  if (!win) return Promise.resolve(false);
  if (win.__MEDIAN_GEOLOCATION_READY__) return Promise.resolve(true);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ready: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ready);
    };

    const timer = setTimeout(() => finish(Boolean(win.__MEDIAN_GEOLOCATION_READY__)), maxWaitMs);

    if (!Array.isArray(win.__MEDIAN_GEOLOCATION_CALLBACKS__)) {
      win.__MEDIAN_GEOLOCATION_CALLBACKS__ = [];
    }
    win.__MEDIAN_GEOLOCATION_CALLBACKS__.push(() => finish(true));

    // Garante que a função global continue registrada caso não tenha sido carregada antes
    if (typeof win.median_geolocation_ready !== 'function') {
      win.median_geolocation_ready = () => {
        win.__MEDIAN_GEOLOCATION_READY__ = true;
        const cbs = win.__MEDIAN_GEOLOCATION_CALLBACKS__ || [];
        win.__MEDIAN_GEOLOCATION_CALLBACKS__ = [];
        cbs.forEach((cb) => {
          try {
            cb();
          } catch {
            // ignore
          }
        });
      };
      win.gonative_geolocation_ready = win.median_geolocation_ready;
    }
  });
}

function invokeMedianBridgeUrl(bridgeUrl: string): void {
  if (typeof document === 'undefined') return;
  try {
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.src = bridgeUrl;
    document.body.appendChild(iframe);
    setTimeout(() => {
      try {
        iframe.remove();
      } catch {
        // ignore
      }
    }, 500);
  } catch {
    // ignore
  }
}

/**
 * Chama o JavaScript Bridge oficial do Median no Android para ativar Location Services
 * e solicitar permissão de localização em runtime antes de chamar navigator.geolocation.
 */
export async function requestMedianRuntimeLocationPermission(): Promise<boolean> {
  const win = getMedianBridgeWindow();
  if (!win || !isMedianWebView()) return false;

  const bridge = win.median || win.gonative;
  let invokedBridge = false;

  const waitShort = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const awaitMaybePromise = async (maybePromise: unknown, timeoutMs = 3000) => {
    if (maybePromise && typeof (maybePromise as Promise<unknown>).then === 'function') {
      try {
        await Promise.race([maybePromise as Promise<unknown>, waitShort(timeoutMs)]);
      } catch {
        // ignore bridge promise rejection
      }
    }
  };

  try {
    if (bridge?.android?.geoLocation?.promptAndroidLocationServices) {
      invokedBridge = true;
      await awaitMaybePromise(bridge.android.geoLocation.promptAndroidLocationServices(), 3000);
    }
  } catch {
    // ignore
  }

  try {
    if (bridge?.android?.geoLocation?.promptLocationServices) {
      invokedBridge = true;
      await awaitMaybePromise(bridge.android.geoLocation.promptLocationServices(), 3000);
    }
  } catch {
    // ignore
  }

  try {
    if (bridge?.permissions?.request) {
      invokedBridge = true;
      await awaitMaybePromise(
        bridge.permissions.request([
          'android.permission.ACCESS_FINE_LOCATION',
          'android.permission.ACCESS_COARSE_LOCATION',
        ]),
        3000
      );
    }
  } catch {
    // ignore
  }

  try {
    if (bridge?.android?.geoLocation?.startWatchingLocation) {
      invokedBridge = true;
      bridge.android.geoLocation.startWatchingLocation();
    }
  } catch {
    // ignore
  }

  // Fallback via URL scheme do Median caso o objeto window.median ainda não tenha exposto geoLocation
  if (!invokedBridge) {
    invokeMedianBridgeUrl('median://android/geoLocation/promptLocationServices');
    invokedBridge = true;
  }

  return invokedBridge;
}

/**
 * Abre as configurações de localização/permissão do app no Median / GoNative WebView Android
 */
export function openAppLocationSettings(): boolean {
  const win = getMedianBridgeWindow();
  if (!win) return false;

  try {
    const bridge = win.median || win.gonative;
    if (bridge?.android?.geoLocation?.promptAndroidLocationServices) {
      bridge.android.geoLocation.promptAndroidLocationServices();
    }
    if (bridge?.android?.geoLocation?.promptLocationServices) {
      bridge.android.geoLocation.promptLocationServices();
    }
    if (bridge?.app?.openAppSettings) {
      bridge.app.openAppSettings();
      return true;
    }
    if (bridge?.permissions?.request) {
      bridge.permissions.request([
        'android.permission.ACCESS_FINE_LOCATION',
        'android.permission.ACCESS_COARSE_LOCATION',
      ]);
      return true;
    }
  } catch {
    // ignore bridge errors
  }

  try {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    if (/median|gonative/i.test(ua)) {
      window.location.href = 'median://app/openAppSettings';
      return true;
    }
  } catch {
    // ignore
  }

  return false;
}

export interface SavedStreetOverride {
  road: string;
  number: string;
  neighborhood: string;
  updatedAt: number;
}

export function normalizeTextKey(value: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function correctNeighborhoodForIndaiatubaStreet(road: string, rawNeighborhood: string): string {
  const cleanRoad = normalizeTextKey(road);
  const cleanNeighborhood = normalizeTextKey(rawNeighborhood);
  const isAdeliaPhilomena =
    cleanRoad.includes('adelia philomena mattioni') ||
    cleanRoad.includes('philomena mattioni');

  if (
    isAdeliaPhilomena &&
    (!cleanNeighborhood ||
      cleanNeighborhood === 'centro' ||
      cleanNeighborhood.includes('uniao'))
  ) {
    return 'Jardim do Sol';
  }

  return (rawNeighborhood || '').trim() || 'Centro';
}

export function parseStructuredIndaiatubaAddress(address: string): {
  road: string;
  number: string;
  neighborhood: string;
} {
  const trimmed = String(address || '').trim();
  if (!trimmed) {
    return { road: '', number: '', neighborhood: '' };
  }

  const withoutCity = trimmed.replace(/,\s*Indaiatuba\s*-?\s*SP\s*$/i, '').trim();
  const dashIdx = withoutCity.lastIndexOf(' - ');
  let leftPart = withoutCity;
  let neighborhoodPart = '';

  if (dashIdx > 0) {
    leftPart = withoutCity.slice(0, dashIdx).trim();
    neighborhoodPart = withoutCity.slice(dashIdx + 3).trim();
  }

  let road = leftPart;
  let number = '';
  const trailingNumMatch = leftPart.match(/^(.*?)[,\s]+(\d{1,5}[a-zA-Z]?)\s*$/);
  if (trailingNumMatch && trailingNumMatch[1].trim().length >= 3) {
    road = trailingNumMatch[1].replace(/,\s*$/, '').trim();
    number = trailingNumMatch[2].trim();
  }

  return {
    road: road.trim(),
    number: number.trim(),
    neighborhood: neighborhoodPart.trim(),
  };
}

function readStreetOverridesMap(): Record<string, SavedStreetOverride> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STREET_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, SavedStreetOverride>;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

export function getStreetAddressOverride(road: string): SavedStreetOverride | null {
  const key = normalizeTextKey(road);
  if (!key || key.length < 3) return null;
  const map = readStreetOverridesMap();
  const entry = map[key];
  if (entry && typeof entry === 'object') {
    return {
      road: String(entry.road || road).trim(),
      number: String(entry.number || '').trim(),
      neighborhood: String(entry.neighborhood || '').trim(),
      updatedAt: Number(entry.updatedAt || Date.now()),
    };
  }
  return null;
}

export function saveStreetAddressOverride(
  road: string,
  number?: string,
  neighborhood?: string
): void {
  if (typeof window === 'undefined') return;
  const cleanRoad = String(road || '').trim();
  const key = normalizeTextKey(cleanRoad);
  if (!key || key.length < 3) return;

  try {
    const map = readStreetOverridesMap();
    const existing = map[key];
    const nextNumber =
      typeof number === 'string' && number.trim().length > 0
        ? number.trim()
        : String(existing?.number || '').trim();
    const nextNeighborhood =
      typeof neighborhood === 'string' && neighborhood.trim().length > 0
        ? correctNeighborhoodForIndaiatubaStreet(cleanRoad, neighborhood.trim())
        : String(existing?.neighborhood || '').trim();

    if (!nextNumber && !nextNeighborhood) return;

    map[key] = {
      road: cleanRoad,
      number: nextNumber,
      neighborhood: nextNeighborhood,
      updatedAt: Date.now(),
    };
    localStorage.setItem(STREET_OVERRIDES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

// Cache de última localização GPS removido permanentemente para nunca retornar endereço antigo/fixo.

/**
 * Converte latitude e longitude reais em endereço de saída SOMENTE de Indaiatuba-SP
 * Usa Nominatim (zoom=18, addressdetails=1) priorizando suburb/neighbourhood/quarter
 * + aplica correção de bairro e preferências salvas por rua no localStorage.
 */
export async function reverseGeocodeCoords(lat: number, lng: number): Promise<{
  success: boolean;
  inIndaiatuba: boolean;
  fullAddress: string;
  road: string;
  number: string;
  neighborhood: string;
  errorMessage?: string;
}> {
  if (!isCoordsWithinIndaiatuba(lat, lng)) {
    return {
      success: false,
      inIndaiatuba: false,
      fullAddress: '',
      road: '',
      number: '',
      neighborhood: '',
      errorMessage: GPS_PERMISSION_OR_CITY_ERROR,
    };
  }

  let road = '';
  let houseNumber = '';
  let neighborhood = '';
  let detectedOtherCity = false;

  const nominatimPromise = (async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3200);
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        String(lat)
      )}&lon=${encodeURIComponent(String(lng))}&addressdetails=1&zoom=18&accept-language=pt-BR`;
      const res = await fetch(url, {
        signal: controller.signal,
        cache: 'no-store',
        headers: {
          'Accept-Language': 'pt-BR,pt;q=0.9',
        },
      });
      if (!res.ok) return null;
      return await res.json();
    } finally {
      clearTimeout(timeoutId);
    }
  })();

  const photonPromise = (async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2800);
    try {
      const photonUrl = `https://photon.komoot.io/reverse?lat=${encodeURIComponent(
        String(lat)
      )}&lon=${encodeURIComponent(String(lng))}`;
      const res = await fetch(photonUrl, {
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!res.ok) return null;
      return await res.json();
    } finally {
      clearTimeout(timeoutId);
    }
  })();

  const [nomRes, phoRes] = await Promise.allSettled([nominatimPromise, photonPromise]);

  if (nomRes.status === 'fulfilled' && nomRes.value) {
    const addr = nomRes.value?.address || {};
    const cityCandidate = String(
      addr.city || addr.town || addr.municipality || addr.village || ''
    )
      .toLowerCase()
      .trim();

    if (cityCandidate && !cityCandidate.includes('indaiatuba')) {
      detectedOtherCity = true;
    } else {
      road = String(
        addr.road ||
          addr.pedestrian ||
          addr.residential ||
          addr.footway ||
          addr.path ||
          addr.street ||
          addr.cycleway ||
          ''
      ).trim();
      houseNumber = String(addr.house_number || '').trim();
      // Prioriza estritamente suburb / neighbourhood / quarter vindos do Nominatim
      neighborhood = String(
        addr.suburb ||
          addr.neighbourhood ||
          addr.quarter ||
          addr.city_district ||
          addr.residential ||
          ''
      ).trim();
    }
  }

  if (detectedOtherCity) {
    return {
      success: false,
      inIndaiatuba: false,
      fullAddress: '',
      road: '',
      number: '',
      neighborhood: '',
      errorMessage: GPS_PERMISSION_OR_CITY_ERROR,
    };
  }

  if (phoRes.status === 'fulfilled' && phoRes.value && (!road || !houseNumber || !neighborhood)) {
    const feat = Array.isArray(phoRes.value?.features) ? phoRes.value.features[0] : null;
    const props = feat?.properties || {};
    const photonCity = String(props.city || props.county || '').toLowerCase().trim();

    if (photonCity && !photonCity.includes('indaiatuba') && !road) {
      return {
        success: false,
        inIndaiatuba: false,
        fullAddress: '',
        road: '',
        number: '',
        neighborhood: '',
        errorMessage: GPS_PERMISSION_OR_CITY_ERROR,
      };
    }

    const photonRoad = String(props.street || props.name || '').trim();
    const photonNum = String(props.housenumber || '').trim();
    const photonNeighborhood = String(props.district || props.locality || '').trim();

    if (!road && photonRoad && photonRoad.toLowerCase() !== 'indaiatuba') {
      road = photonRoad;
    }
    if (!houseNumber && photonNum) {
      houseNumber = photonNum;
    }
    if (!neighborhood && photonNeighborhood) {
      neighborhood = photonNeighborhood;
    }
  }

  if (!road || road.toLowerCase() === 'indaiatuba') {
    return {
      success: false,
      inIndaiatuba: true,
      fullAddress: '',
      road: '',
      number: '',
      neighborhood: '',
      errorMessage: GPS_PERMISSION_OR_CITY_ERROR,
    };
  }

  const finalNeighborhood = correctNeighborhoodForIndaiatubaStreet(road, neighborhood);
  const finalNumber = houseNumber;

  const fullAddress = finalNumber
    ? `${road}, ${finalNumber} - ${finalNeighborhood}, Indaiatuba-SP`
    : `${road} - ${finalNeighborhood}, Indaiatuba-SP`;

  return {
    success: true,
    inIndaiatuba: true,
    fullAddress,
    road,
    number: finalNumber,
    neighborhood: finalNeighborhood,
  };
}

/**
 * Converte latitude e longitude reais em endereço real para Central de Segurança (sem cache e sem endereço fixo).
 */
export async function reverseGeocodeLiveCoordinates(
  lat: number,
  lng: number
): Promise<string> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return '';

  let road = '';
  let houseNumber = '';
  let neighborhood = '';
  let city = '';
  let state = '';
  let displayNameFallback = '';

  const nominatimPromise = (async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        String(lat)
      )}&lon=${encodeURIComponent(String(lng))}&addressdetails=1&zoom=18&accept-language=pt-BR`;
      const res = await fetch(url, {
        signal: controller.signal,
        cache: 'no-store',
        headers: {
          'Accept-Language': 'pt-BR,pt;q=0.9',
        },
      });
      if (!res.ok) return null;
      return await res.json();
    } finally {
      clearTimeout(timeoutId);
    }
  })();

  const photonPromise = (async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);
    try {
      const photonUrl = `https://photon.komoot.io/reverse?lat=${encodeURIComponent(
        String(lat)
      )}&lon=${encodeURIComponent(String(lng))}`;
      const res = await fetch(photonUrl, {
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!res.ok) return null;
      return await res.json();
    } finally {
      clearTimeout(timeoutId);
    }
  })();

  const [nomRes, phoRes] = await Promise.allSettled([nominatimPromise, photonPromise]);

  if (nomRes.status === 'fulfilled' && nomRes.value) {
    const addr = nomRes.value?.address || {};
    road = String(
      addr.road ||
        addr.pedestrian ||
        addr.residential ||
        addr.footway ||
        addr.path ||
        addr.street ||
        addr.cycleway ||
        ''
    ).trim();
    houseNumber = String(addr.house_number || '').trim();
    neighborhood = String(
      addr.suburb ||
        addr.neighbourhood ||
        addr.quarter ||
        addr.city_district ||
        addr.residential ||
        ''
    ).trim();
    city = String(addr.city || addr.town || addr.municipality || addr.village || '').trim();
    const rawState = String(addr['ISO3166-2-lvl4'] || addr.state || '').trim();
    state = rawState.includes('-') ? rawState.split('-').pop() || rawState : rawState;
    if (nomRes.value?.display_name) {
      displayNameFallback = String(nomRes.value.display_name).trim();
    }
  }

  if (phoRes.status === 'fulfilled' && phoRes.value && (!road || !houseNumber || !neighborhood || !city)) {
    const feat = Array.isArray(phoRes.value?.features) ? phoRes.value.features[0] : null;
    const props = feat?.properties || {};
    if (!road && props.street) road = String(props.street).trim();
    if (!road && props.name) road = String(props.name).trim();
    if (!houseNumber && props.housenumber) houseNumber = String(props.housenumber).trim();
    if (!neighborhood && (props.district || props.locality)) {
      neighborhood = String(props.district || props.locality).trim();
    }
    if (!city && (props.city || props.county)) {
      city = String(props.city || props.county).trim();
    }
    if (!state && props.state) {
      state = String(props.state).trim();
    }
  }

  if (city.toLowerCase() === 'indaiatuba' && road) {
    neighborhood = correctNeighborhoodForIndaiatubaStreet(road, neighborhood);
    if (!state || state.toLowerCase() === 'são paulo' || state.toLowerCase() === 'sao paulo') {
      state = 'SP';
    }
  }

  if (road) {
    const streetPart = houseNumber ? `${road}, ${houseNumber}` : road;
    const areaPart = neighborhood ? ` - ${neighborhood}` : '';
    const cityPart = city ? `, ${city}${state ? `-${state}` : ''}` : '';
    return `${streetPart}${areaPart}${cityPart}`;
  }

  if (displayNameFallback) {
    return displayNameFallback;
  }

  return `Lat ${lat.toFixed(6)}, Lng ${lng.toFixed(6)}`;
}

export type GpsErrorCode =
  | 'PERMISSION_DENIED'
  | 'POSITION_UNAVAILABLE'
  | 'TIMEOUT'
  | 'UNSUPPORTED'
  | 'OUTSIDE_CITY'
  | 'GEOCODE_FAILED';

export interface KnownGpsPlace {
  id: string;
  name: string;
  preposition: 'no' | 'na';
  shortAddress: string;
  fullAddress: string;
  lat: number;
  lng: number;
}

export interface NearbyKnownGpsPlace extends KnownGpsPlace {
  distanceMeters: number;
}

export const INDAIATUBA_KNOWN_GPS_PLACES: KnownGpsPlace[] = [
  {
    id: 'hosp-dia',
    name: 'Hospital Dia',
    preposition: 'no',
    shortAddress: 'Av. Visconde de Indaiatuba, 199 - Vila Vitória',
    fullAddress: 'Av. Visconde de Indaiatuba, 199 - Vila Vitória, Indaiatuba-SP',
    lat: -23.08755,
    lng: -47.20215,
  },
  {
    id: 'hosp-haoc',
    name: 'Hospital HAOC',
    preposition: 'no',
    shortAddress: 'Av. Francisco de Paula Leite, 399 - Jardim Santa Cruz',
    fullAddress: 'Av. Francisco de Paula Leite, 399 - Jardim Santa Cruz, Indaiatuba-SP',
    lat: -23.0930125,
    lng: -47.2127211,
  },
  {
    id: 'hosp-santa-ignes',
    name: 'Hospital Santa Ignês',
    preposition: 'no',
    shortAddress: 'Av. Presidente Vargas, 1591 - Jardim América',
    fullAddress: 'Av. Presidente Vargas, 1591 - Jardim América, Indaiatuba-SP',
    lat: -23.0849312,
    lng: -47.1963539,
  },
  {
    id: 'upa-indaiatuba',
    name: 'UPA Indaiatuba',
    preposition: 'na',
    shortAddress: 'Av. Eng. Fábio Roberto Barnabé, 5777 - Jardim Morada do Sol',
    fullAddress: 'Av. Eng. Fábio Roberto Barnabé, 5777 - Jardim Morada do Sol, Indaiatuba-SP',
    lat: -23.1192024,
    lng: -47.2334069,
  },
  {
    id: 'polo-shopping',
    name: 'Polo Shopping Indaiatuba',
    preposition: 'no',
    shortAddress: 'Alameda Filtros Mann, 670 - Jardim Tropical',
    fullAddress: 'Alameda Filtros Mann, 670 - Jardim Tropical, Indaiatuba-SP',
    lat: -23.116911,
    lng: -47.2196422,
  },
  {
    id: 'shopping-jaragua',
    name: 'Shopping Jaraguá Indaiatuba',
    preposition: 'no',
    shortAddress: 'Rua Quinze de Novembro, 1200 - Centro',
    fullAddress: 'Rua Quinze de Novembro, 1200 - Centro, Indaiatuba-SP',
    lat: -23.0835536,
    lng: -47.212987,
  },
  {
    id: 'rodoviaria-indaiatuba',
    name: 'Terminal Rodoviário de Indaiatuba',
    preposition: 'no',
    shortAddress: 'Rua Alberto Santos Dumont, 400 - Jardim Belo Horizonte',
    fullAddress: 'Rua Alberto Santos Dumont, 400 - Jardim Belo Horizonte, Indaiatuba-SP',
    lat: -23.1098922,
    lng: -47.2094666,
  },
  {
    id: 'prefeitura-indaiatuba',
    name: 'Prefeitura de Indaiatuba',
    preposition: 'na',
    shortAddress: 'Av. Eng. Fábio Roberto Barnabé, 2800 - Jardim Esplanada II',
    fullAddress: 'Av. Eng. Fábio Roberto Barnabé, 2800 - Jardim Esplanada II, Indaiatuba-SP',
    lat: -23.092297,
    lng: -47.2299063,
  },
  {
    id: 'poupatempo-indaiatuba',
    name: 'Poupatempo Indaiatuba',
    preposition: 'no',
    shortAddress: 'Rua das Primaveras, 1050 - Jardim Pompéia',
    fullAddress: 'Rua das Primaveras, 1050 - Jardim Pompéia, Indaiatuba-SP',
    lat: -23.0961333,
    lng: -47.2241383,
  },
  {
    id: 'fatec-indaiatuba',
    name: 'FATEC Indaiatuba',
    preposition: 'na',
    shortAddress: 'Rua Dom Pedro I, 65 - Cidade Nova I',
    fullAddress: 'Rua Dom Pedro I, 65 - Cidade Nova I, Indaiatuba-SP',
    lat: -23.0835675,
    lng: -47.2009227,
  },
  {
    id: 'parque-da-crianca',
    name: 'Parque da Criança',
    preposition: 'no',
    shortAddress: 'Av. Eng. Fábio Roberto Barnabé, 3379 - Parque Ecológico',
    fullAddress: 'Av. Eng. Fábio Roberto Barnabé, 3379 - Parque Ecológico, Indaiatuba-SP',
    lat: -23.1007321,
    lng: -47.2266262,
  },
  {
    id: 'ciaei-indaiatuba',
    name: 'CIAEI Indaiatuba',
    preposition: 'no',
    shortAddress: 'Av. Eng. Fábio Roberto Barnabé, 3665 - Jardim Regina',
    fullAddress: 'Av. Eng. Fábio Roberto Barnabé, 3665 - Jardim Regina, Indaiatuba-SP',
    lat: -23.0988657,
    lng: -47.2280179,
  },
];

export function findNearestKnownPlace(
  lat: number,
  lng: number,
  maxDistanceMeters = 200
): NearbyKnownGpsPlace | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  let closest: NearbyKnownGpsPlace | null = null;
  for (const place of INDAIATUBA_KNOWN_GPS_PLACES) {
    const distanceMeters = Math.round(calculateDistanceKm(lat, lng, place.lat, place.lng) * 1000);
    if (distanceMeters <= maxDistanceMeters) {
      if (!closest || distanceMeters < closest.distanceMeters) {
        closest = { ...place, distanceMeters };
      }
    }
  }
  return closest;
}

export interface FastGpsLookupResult {
  status: 'ok' | 'outside_indaiatuba' | 'error';
  errorCode?: GpsErrorCode;
  lat?: number;
  lng?: number;
  accuracy?: number;
  fullAddress?: string;
  road?: string;
  number?: string;
  neighborhood?: string;
  nearbyKnownPlace?: NearbyKnownGpsPlace;
  notice?: string;
  errorMessage?: string;
}

export interface FastGpsLookupOptions {
  onStatusMessage?: (msg: string) => void;
  targetAccuracyMeters?: number;
  maxWaitMs?: number;
}

/**
 * Busca posição NOVA do celular com alta precisão (sem cache, sem última localização):
 * - Usa enableHighAccuracy: true, timeout: 15000ms, maximumAge: 0
 * - Refina via watchPosition por até 15s para evitar amostra inicial imprecisa de torre/IP
 * - Retorna precisão em metros junto com rua, número e bairro reais
 * - Detecta lugar conhecido em até 200m (somente como sugestão para confirmação)
 * - Em caso de erro/permissão negada/GPS desligado, retorna erro claro sem inventar endereço
 */
export async function requestCurrentLocationFast(
  options?: FastGpsLookupOptions
): Promise<FastGpsLookupResult> {
  clearSavedPickupGpsStorage();
  const timeoutMs = options?.maxWaitMs ?? 15000;
  const inMedian = isMedianWebView();

  const buildErrorResult = (errorCode: GpsErrorCode): FastGpsLookupResult => {
    let errorMessage = GPS_CHROME_PRECISE_RETRY_MESSAGE;
    if (errorCode === 'PERMISSION_DENIED') {
      errorMessage =
        'Permissão de localização negada. Libere a localização precisa do Chrome e toque em Meu GPS de novo.';
    } else if (errorCode === 'TIMEOUT' || errorCode === 'POSITION_UNAVAILABLE') {
      errorMessage =
        'GPS desligado ou sem sinal preciso no momento. Libere a localização precisa do Chrome e toque em Meu GPS de novo.';
    } else if (errorCode === 'OUTSIDE_CITY' || errorCode === 'GEOCODE_FAILED') {
      errorMessage =
        'Não foi possível identificar sua rua atual. Libere a localização precisa do Chrome e toque em Meu GPS de novo.';
    } else if (errorCode === 'UNSUPPORTED') {
      errorMessage =
        'GPS indisponível neste aparelho. Libere a localização precisa do Chrome e toque em Meu GPS de novo.';
    }
    return {
      status: 'error',
      errorCode,
      errorMessage,
    };
  };

  const resolveFromPosition = async (pos: GeolocationPosition): Promise<FastGpsLookupResult> => {
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    const accuracy =
      typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
        ? Math.round(pos.coords.accuracy)
        : undefined;
    const nearbyKnownPlace = findNearestKnownPlace(lat, lng, 200) || undefined;

    try {
      const geoResult = await reverseGeocodeCoords(lat, lng);
      if (!geoResult.inIndaiatuba) {
        return {
          status: 'outside_indaiatuba',
          errorCode: 'OUTSIDE_CITY',
          errorMessage:
            'Localização fora de Indaiatuba-SP. Libere a localização precisa do Chrome e toque em Meu GPS de novo.',
        };
      }
      if (!geoResult.success || !geoResult.fullAddress) {
        return buildErrorResult('GEOCODE_FAILED');
      }
      return {
        status: 'ok',
        lat,
        lng,
        accuracy,
        fullAddress: geoResult.fullAddress,
        road: geoResult.road,
        number: geoResult.number,
        neighborhood: geoResult.neighborhood,
        nearbyKnownPlace,
      };
    } catch {
      return buildErrorResult('GEOCODE_FAILED');
    }
  };

  const acquireFreshHighAccuracyPosition = (): Promise<{
    pos?: GeolocationPosition;
    errCode?: number;
  }> =>
    new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        resolve({ errCode: -1 });
        return;
      }

      let settled = false;
      let watchId: number | null = null;
      let bestPos: GeolocationPosition | null = null;
      let overallTimer: ReturnType<typeof setTimeout> | null = null;
      let settleBestTimer: ReturnType<typeof setTimeout> | null = null;

      const finish = (result: { pos?: GeolocationPosition; errCode?: number }) => {
        if (settled) return;
        settled = true;
        if (overallTimer) clearTimeout(overallTimer);
        if (settleBestTimer) clearTimeout(settleBestTimer);
        if (watchId !== null) {
          try {
            navigator.geolocation.clearWatch(watchId);
          } catch {}
        }
        resolve(result);
      };

      overallTimer = setTimeout(() => {
        if (bestPos && bestPos.coords.accuracy <= 350) {
          finish({ pos: bestPos });
        } else {
          finish({ errCode: 3 });
        }
      }, timeoutMs);

      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (settled) return;
          const acc = typeof pos.coords.accuracy === 'number' ? pos.coords.accuracy : 9999;

          if (!bestPos || acc < bestPos.coords.accuracy) {
            bestPos = pos;
          }

          // Amostra GPS precisa (<= 45m): usa imediatamente
          if (acc <= 45) {
            finish({ pos });
            return;
          }

          options?.onStatusMessage?.(`Buscando seu GPS... (${Math.round(acc)}m)`);

          // Se vier amostra intermediária (ex: Wi-Fi ~50-250m), aguarda até 5.5s por amostra ainda mais precisa
          if (acc <= 250 && !settleBestTimer) {
            settleBestTimer = setTimeout(() => {
              if (bestPos && bestPos.coords.accuracy <= 250) {
                finish({ pos: bestPos });
              }
            }, 5500);
          }
        },
        (err) => {
          if (err?.code === 1) {
            finish({ errCode: 1 });
            return;
          }
          if (bestPos && bestPos.coords.accuracy <= 350) {
            finish({ pos: bestPos });
            return;
          }
          finish({ errCode: err?.code ?? 2 });
        },
        {
          enableHighAccuracy: true,
          timeout: timeoutMs,
          maximumAge: 0,
        }
      );
    });

  // 1. No APK do Median: espera median_geolocation_ready() + chama Bridge de permissão em runtime
  if (inMedian) {
    options?.onStatusMessage?.('Buscando seu GPS...');
    await Promise.allSettled([
      waitForMedianGeolocationReady(2500),
      requestMedianRuntimeLocationPermission(),
    ]);
    await new Promise((r) => setTimeout(r, 350));
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return buildErrorResult('UNSUPPORTED');
  }

  options?.onStatusMessage?.('Buscando seu GPS...');

  // 2. Busca posição NOVA em alta precisão por até 15s (sem cache, sem fallback de localização antiga)
  let attempt = await acquireFreshHighAccuracyPosition();

  if (attempt.pos) {
    return resolveFromPosition(attempt.pos);
  }

  // Se dentro do Median deu PERMISSION_DENIED na 1ª chamada, aciona Bridge mais uma vez e retenta
  if (inMedian && attempt.errCode === 1) {
    options?.onStatusMessage?.('Buscando seu GPS...');
    await requestMedianRuntimeLocationPermission();
    await waitForMedianGeolocationReady(2000);
    await new Promise((r) => setTimeout(r, 700));

    attempt = await acquireFreshHighAccuracyPosition();
    if (attempt.pos) {
      return resolveFromPosition(attempt.pos);
    }
  }

  if (attempt.errCode === 1) {
    return buildErrorResult('PERMISSION_DENIED');
  }

  return buildErrorResult(attempt.errCode === 3 ? 'TIMEOUT' : 'POSITION_UNAVAILABLE');
}

