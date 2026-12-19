/**
 * Serviço de Reconhecimento de Voz e Busca de Lugares em Indaiatuba (pt-BR) para Passageiros
 * - Solicita permissão de microfone de forma explícita
 * - Converte fala em texto usando Web Speech API (SpeechRecognition / webkitSpeechRecognition)
 * - Remove expressões de intenção ("quero ir no...", "me leva para...", "destino é...", "vou para...")
 * - Busca lugares conhecidos de Indaiatuba + endereços reais com RUA, NÚMERO e BAIRRO (até 3 opções)
 * - Mantém o número falado quando o passageiro informa endereço com número
 * - Fala alertas de retorno em pt-BR via speechSynthesis
 */

import {
  correctNeighborhoodForIndaiatubaStreet,
  extractAddressNumber,
  isCoordsWithinIndaiatuba,
  normalizeTextKey,
  searchAddressAutocomplete,
} from './addressSearchService';
import {
  getApprovedReferencePlacesSync,
  loadApprovedReferencePlaces,
} from './missingPlacesLearningService';

export interface ParsedVoiceRideCommand {
  rawTranscript: string;
  originText?: string;
  destinationText: string;
}

export interface VoicePlaceCandidate {
  id: string;
  placeName: string;
  streetWithNumber: string;
  neighborhood: string;
  fullAddress: string; // Sempre no formato: "Rua/Av, Número - Bairro, Indaiatuba"
  lat: number;
  lng: number;
}

export interface VoiceRecognitionCallbacks {
  onListeningStart?: () => void;
  onInterimText?: (text: string) => void;
  onResult: (parsed: ParsedVoiceRideCommand) => void;
  onError: (reason: 'not-understood' | 'permission-denied' | 'unsupported') => void;
}

export const VOICE_NOT_UNDERSTOOD_MESSAGE =
  'Não entendi, tente falar de novo ou digite o endereço.';

export const VOICE_PLACE_NOT_FOUND_MESSAGE =
  'Não achei esse lugar, fale de novo ou digite.';

interface KnownIndaiatubaPlace {
  id: string;
  placeName: string;
  aliases: string[];
  street: string;
  number: string;
  neighborhood: string;
  lat: number;
  lng: number;
}

const INDAIATUBA_KNOWN_PLACES: KnownIndaiatubaPlace[] = [
  {
    id: 'ind-hosp-dia',
    placeName: 'Hospital Dia',
    aliases: ['hospital dia', 'hospital dia indaiatuba', 'hospital dia renato riggio', 'visconde de indaiatuba', 'hospital'],
    street: 'Av. Visconde de Indaiatuba',
    number: '199',
    neighborhood: 'Vila Vitória',
    lat: -23.0912,
    lng: -47.2065,
  },
  {
    id: 'ind-haoc',
    placeName: 'Hospital Augusto de Oliveira Camargo / HAOC',
    aliases: ['hospital haoc', 'haoc', 'hospital augusto de oliveira camargo', 'augusto de oliveira camargo', 'hospital indaiatuba', 'pronto socorro', 'hospital'],
    street: 'Av. Francisco de Paula Leite',
    number: '399',
    neighborhood: 'Jardim Santa Cruz',
    lat: -23.0890,
    lng: -47.2135,
  },
  {
    id: 'ind-santa-ignes',
    placeName: 'Hospital Santa Ignês',
    aliases: ['hospital santa ignes', 'santa ignes', 'hospital santa ines', 'santa ines', 'hospital'],
    street: 'Av. Presidente Vargas',
    number: '1591',
    neighborhood: 'Cidade Nova',
    lat: -23.0845,
    lng: -47.2001,
  },
  {
    id: 'ind-day-hospital',
    placeName: 'Indaiatuba Day Hospital',
    aliases: ['indaiatuba day hospital', 'day hospital', 'day hospital indaiatuba', 'hospital'],
    street: 'Av. Fábio Ferraz Bicudo',
    number: '293',
    neighborhood: 'Jardim Esplanada',
    lat: -23.08633,
    lng: -47.23662,
  },
  {
    id: 'ind-upa',
    placeName: 'UPA Indaiatuba',
    aliases: ['upa', 'upa indaiatuba', 'upa morada do sol', 'unidade de pronto atendimento', 'hospital'],
    street: 'Av. Eng. Fábio Roberto Barnabé',
    number: '6020',
    neighborhood: 'Jardim Morada do Sol',
    lat: -23.1165,
    lng: -47.2395,
  },
  {
    id: 'ind-polo-shopping',
    placeName: 'Polo Shopping Indaiatuba',
    aliases: ['polo shopping', 'polo', 'shopping polo', 'shopping indaiatuba', 'filtros mann'],
    street: 'Alameda Filtros Mann',
    number: '670',
    neighborhood: 'Jardim Tropical',
    lat: -23.0682,
    lng: -47.2024,
  },
  {
    id: 'ind-shopping-jaragua',
    placeName: 'Shopping Jaraguá Indaiatuba',
    aliases: ['shopping jaragua', 'jaragua', 'shopping centro', 'shopping'],
    street: 'Rua Quinze de Novembro',
    number: '1200',
    neighborhood: 'Centro',
    lat: -23.0872,
    lng: -47.2143,
  },
  {
    id: 'ind-rodoviaria',
    placeName: 'Terminal Rodoviário de Indaiatuba',
    aliases: ['rodoviaria', 'terminal rodoviario', 'rodoviaria de indaiatuba', 'estacao rodoviaria'],
    street: 'Rua Alberto Santos Dumont',
    number: '400',
    neighborhood: 'Jardim Belo Horizonte',
    lat: -23.0760,
    lng: -47.2070,
  },
  {
    id: 'ind-parque-ecologico',
    placeName: 'Parque Ecológico (Portão Principal)',
    aliases: ['parque ecologico', 'parque', 'lago do parque ecologico'],
    street: 'Av. Eng. Fábio Roberto Barnabé',
    number: '2800',
    neighborhood: 'Parque Ecológico',
    lat: -23.0955,
    lng: -47.2250,
  },
  {
    id: 'ind-parque-crianca',
    placeName: 'Parque da Criança',
    aliases: ['parque da crianca', 'parque tematico', 'parque aquatico'],
    street: 'Av. Eng. Fábio Roberto Barnabé',
    number: '3379',
    neighborhood: 'Parque Ecológico',
    lat: -23.0991,
    lng: -47.2279,
  },
  {
    id: 'ind-prefeitura',
    placeName: 'Prefeitura de Indaiatuba',
    aliases: ['prefeitura', 'prefeitura municipal', 'prefeitura de indaiatuba', 'paço municipal'],
    street: 'Av. Eng. Fábio Roberto Barnabé',
    number: '2800',
    neighborhood: 'Jardim Esplanada II',
    lat: -23.0949,
    lng: -47.2244,
  },
  {
    id: 'ind-poupatempo',
    placeName: 'Poupatempo Indaiatuba',
    aliases: ['poupatempo', 'poupa tempo', 'poupatempo indaiatuba'],
    street: 'Rua das Primaveras',
    number: '1050',
    neighborhood: 'Jardim Pompéia',
    lat: -23.0998,
    lng: -47.2094,
  },
  {
    id: 'ind-fatec',
    placeName: 'FATEC Indaiatuba',
    aliases: ['fatec', 'fatec indaiatuba', 'faculdade fatec'],
    street: 'Rua Dom Pedro I',
    number: '65',
    neighborhood: 'Cidade Nova I',
    lat: -23.0846,
    lng: -47.2097,
  },
  {
    id: 'ind-unimax',
    placeName: 'Centro Universitário UniMAX',
    aliases: ['unimax', 'max planck', 'faculdade max planck', 'faculdade unimax'],
    street: 'Av. 9 de Dezembro',
    number: '460',
    neighborhood: 'Jardim Pedroso',
    lat: -23.0811,
    lng: -47.2116,
  },
  {
    id: 'ind-cet',
    placeName: 'Centro Esportivo do Trabalhador',
    aliases: [
      'centro esportivo do trabalhador',
      'centro esportivo',
      'cet',
      'cet indaiatuba',
      'esportivo do trabalhador',
    ],
    street: 'Av. Conceição',
    number: '1885',
    neighborhood: 'Cidade Nova',
    lat: -23.0655,
    lng: -47.199,
  },
  {
    id: 'ind-centro-15',
    placeName: 'Centro de Indaiatuba (Rua 15 de Novembro)',
    aliases: ['centro', 'centro de indaiatuba', 'praca dom pedro', 'rua 15', 'rua quinze'],
    street: 'Rua 15 de Novembro',
    number: '840',
    neighborhood: 'Centro',
    lat: -23.0890,
    lng: -47.2160,
  },
  {
    id: 'ind-centro-vargas',
    placeName: 'Centro Gastronômico (Av. Presidente Vargas)',
    aliases: ['centro', 'presidente vargas', 'avenida presidente vargas'],
    street: 'Av. Presidente Vargas',
    number: '1180',
    neighborhood: 'Centro',
    lat: -23.0842,
    lng: -47.2118,
  },
  {
    id: 'ind-igreja-matriz',
    placeName: 'Praça do Centro / Praça Prudente de Moraes / Igreja Matriz',
    aliases: [
      'praca do centro',
      'praca prudente de moraes',
      'prudente de moraes',
      'praca da matriz',
      'igreja matriz',
      'matriz',
      'candelaria',
      'igreja matriz nossa senhora da candelaria',
      'centro',
    ],
    street: 'Praça Prudente de Moraes',
    number: 's/n',
    neighborhood: 'Centro',
    lat: -23.0880,
    lng: -47.2170,
  },
  {
    id: 'ind-paguemenos-vargas',
    placeName: 'Supermercado Pague Menos (Presidente Vargas)',
    aliases: ['supermercado', 'pague menos', 'supermercado pague menos', 'mercado'],
    street: 'Av. Presidente Vargas',
    number: '1550',
    neighborhood: 'Cidade Nova',
    lat: -23.0831,
    lng: -47.2102,
  },
  {
    id: 'ind-goodbom-centro',
    placeName: 'Supermercado GoodBom (Centro)',
    aliases: ['supermercado', 'goodbom', 'good bom', 'supermercado goodbom', 'mercado'],
    street: 'Rua Humaitá',
    number: '1814',
    neighborhood: 'Centro',
    lat: -23.0859,
    lng: -47.2194,
  },
  {
    id: 'ind-sonda',
    placeName: 'Sonda Supermercados',
    aliases: ['supermercado', 'sonda', 'supermercado sonda', 'mercado'],
    street: 'Av. Francisco de Paula Leite',
    number: '1020',
    neighborhood: 'Jardim Santa Cruz',
    lat: -23.0938,
    lng: -47.2149,
  },
  {
    id: 'ind-tenda',
    placeName: 'Tenda Atacado Indaiatuba',
    aliases: ['tenda', 'tenda atacado', 'atacado', 'supermercado'],
    street: 'Av. Francisco de Paula Leite',
    number: '2785',
    neighborhood: 'Jardim Califórnia',
    lat: -23.1068,
    lng: -47.2211,
  },
  {
    id: 'ind-covabra',
    placeName: 'Supermercado Covabra',
    aliases: ['covabra', 'supermercado covabra', 'supermercado'],
    street: 'Av. Presidente Kennedy',
    number: '1095',
    neighborhood: 'Cidade Nova I',
    lat: -23.0825,
    lng: -47.2108,
  },
  {
    id: 'ind-sumerbol-cidade-nova',
    placeName: 'Sumerbol Cidade Nova',
    aliases: [
      'sumerbol',
      'sumerbol cidade nova',
      'sumerbol kennedy',
      'sumerbol da kennedy',
      'sumerbol presidente kennedy',
      'sumerbol av kennedy',
      'sumerbol da av kennedy',
      'sumerbol avenida kennedy',
      'supermercado sumerbol',
      'supermercado sumerbol cidade nova',
      'supermercado sumerbol kennedy',
    ],
    street: 'Av. Presidente Kennedy',
    number: '895',
    neighborhood: 'Cidade Nova',
    lat: -23.0820885,
    lng: -47.2056479,
  },
  {
    id: 'ind-sumerbol-parque-ecologico',
    placeName: 'Sumerbol Parque Ecológico',
    aliases: [
      'sumerbol',
      'sumerbol parque ecologico',
      'sumerbol do parque ecologico',
      'sumerbol parque',
      'sumerbol do parque',
      'sumerbol chacara areal',
      'sumerbol areal',
      'sumerbol fabio barnabe',
      'sumerbol fabio roberto barnabe',
      'supermercado sumerbol',
      'supermercado sumerbol parque ecologico',
    ],
    street: 'Av. Eng. Fábio Roberto Barnabé',
    number: '1260',
    neighborhood: 'Chácara Areal',
    lat: -23.079558,
    lng: -47.223917,
  },
  {
    id: 'ind-sumerbol-morada-do-sol',
    placeName: 'Sumerbol Morada do Sol',
    aliases: [
      'sumerbol',
      'sumerbol morada do sol',
      'sumerbol da morada do sol',
      'sumerbol morada',
      'sumerbol da morada',
      'sumerbol jardim morada do sol',
      'sumerbol jose da silva maciel',
      'supermercado sumerbol',
      'supermercado sumerbol morada do sol',
    ],
    street: 'Rua José da Silva Maciel',
    number: '81',
    neighborhood: 'Jardim Morada do Sol',
    lat: -23.120563,
    lng: -47.225605,
  },
  {
    id: 'ind-sao-vicente-parque-nacoes',
    placeName: 'São Vicente Parque das Nações',
    aliases: [
      'sao vicente',
      'supermercado sao vicente',
      'mercado sao vicente',
      'sao vicente parque das nacoes',
      'supermercado sao vicente parque das nacoes',
      'sao vicente francisco de paula leite',
      'sao vicente paula leite',
    ],
    street: 'Av. Francisco de Paula Leite',
    number: '2223',
    neighborhood: 'Parque das Nações',
    lat: -23.0954,
    lng: -47.2153,
  },
  {
    id: 'ind-sao-vicente-morada-sol',
    placeName: 'São Vicente Morada do Sol',
    aliases: [
      'sao vicente',
      'supermercado sao vicente',
      'mercado sao vicente',
      'sao vicente morada do sol',
      'supermercado sao vicente morada do sol',
      'sao vicente morada',
      'sao vicente joao martini',
    ],
    street: 'Rua João Martini',
    number: '1791',
    neighborhood: 'Jardim Morada do Sol',
    lat: -23.1153,
    lng: -47.2408,
  },
  {
    id: 'ind-sao-vicente-aqui-se-vive',
    placeName: 'São Vicente Aqui se Vive',
    aliases: [
      'sao vicente',
      'supermercado sao vicente',
      'mercado sao vicente',
      'sao vicente aqui se vive',
      'supermercado sao vicente aqui se vive',
      'sao vicente tupinambas',
    ],
    street: 'Rua Tupinambas',
    number: '617',
    neighborhood: 'Aqui se Vive',
    lat: -23.077025,
    lng: -47.198001,
  },
  {
    id: 'ind-mcdonalds-jaragua',
    placeName: "McDonald's Shopping Jaraguá",
    aliases: [
      'mcdonalds',
      "mcdonald's",
      'mc donalds',
      "mc donald's",
      'mequi',
      'mcdonalds shopping jaragua',
      "mcdonald's shopping jaragua",
      'mcdonalds jaragua',
      'mequi shopping jaragua',
      'mequi jaragua',
      'mcdonalds centro',
    ],
    street: 'Rua Quinze de Novembro',
    number: '1200',
    neighborhood: 'Centro',
    lat: -23.0872,
    lng: -47.2143,
  },
  {
    id: 'ind-mcdonalds-polo',
    placeName: "McDonald's Polo Shopping",
    aliases: [
      'mcdonalds',
      "mcdonald's",
      'mc donalds',
      "mc donald's",
      'mequi',
      'mcdonalds polo shopping',
      "mcdonald's polo shopping",
      'mcdonalds polo',
      'mequi polo shopping',
      'mequi polo',
    ],
    street: 'Alameda Filtros Mann',
    number: '670',
    neighborhood: 'Jardim Tropical',
    lat: -23.0682,
    lng: -47.2024,
  },
  {
    id: 'ind-burger-king-polo',
    placeName: 'Burger King Polo Shopping',
    aliases: [
      'burger king',
      'burguer king',
      'bk',
      'burger king polo shopping',
      'burger king polo',
      'burguer king polo',
      'bk polo shopping',
      'bk polo',
    ],
    street: 'Alameda Filtros Mann',
    number: '670',
    neighborhood: 'Jardim Tropical',
    lat: -23.0682,
    lng: -47.2024,
  },
  {
    id: 'ind-burger-king-jaragua',
    placeName: 'Burger King Shopping Jaraguá',
    aliases: [
      'burger king',
      'burguer king',
      'bk',
      'burger king shopping jaragua',
      'burger king jaragua',
      'burguer king jaragua',
      'bk shopping jaragua',
      'bk jaragua',
      'burger king centro',
    ],
    street: 'Rua Quinze de Novembro',
    number: '1200',
    neighborhood: 'Centro',
    lat: -23.0872,
    lng: -47.2143,
  },
  {
    id: 'ind-burger-king-parque',
    placeName: 'Burger King Parque Ecológico',
    aliases: [
      'burger king',
      'burguer king',
      'bk',
      'burger king parque ecologico',
      'burger king parque',
      'burguer king parque ecologico',
      'bk parque ecologico',
      'bk parque',
    ],
    street: 'Av. Eng. Fábio Roberto Barnabé',
    number: '1517',
    neighborhood: 'Jardim Tancredo Neves',
    lat: -23.0975,
    lng: -47.2185,
  },
  {
    id: 'ind-casarao-cafe',
    placeName: 'Casarão Café Colonial',
    aliases: [
      'casarao',
      'casarao cafe colonial',
      'cafe colonial casarao',
      'cafe colonial',
    ],
    street: 'Av. Coronel Antônio Estanislau do Amaral',
    number: '1771',
    neighborhood: 'Jardim Juliana',
    lat: -23.08009,
    lng: -47.18099,
  },
  {
    id: 'ind-bar-do-bode',
    placeName: 'Bar do Bode',
    aliases: ['bar do bode', 'bode', 'restaurante bar do bode'],
    street: 'Av. Higienópolis',
    number: '421',
    neighborhood: 'Jardim Paulista II',
    lat: -23.0945,
    lng: -47.1645,
  },
  {
    id: 'ind-bar-do-pezao',
    placeName: 'Bar do Pezão / Pezão Bar',
    aliases: ['bar do pezao', 'pezao bar', 'pezao', 'restaurante pezao'],
    street: 'Av. Presidente Kennedy',
    number: '1569',
    neighborhood: 'Cidade Nova',
    lat: -23.0815,
    lng: -47.2015,
  },
  {
    id: 'ind-ze-ferreira',
    placeName: 'Restaurante Zé Ferreira / Bar do Zé Ferreira',
    aliases: [
      'ze ferreira',
      'restaurante ze ferreira',
      'bar do ze ferreira',
      'bar ze ferreira',
      'restaurante do ze ferreira',
    ],
    street: 'Rua Dr. Oswaldo Cruz',
    number: '11',
    neighborhood: 'Jardim Rossignatti',
    lat: -23.0901,
    lng: -47.2182,
  },
  {
    id: 'ind-clube9',
    placeName: 'Clube 9 de Julho',
    aliases: ['clube 9', 'clube 9 de julho', 'clube nove de julho', 'nove de julho', '9 de julho'],
    street: 'Av. Presidente Vargas',
    number: '2000',
    neighborhood: 'Vila Homero',
    lat: -23.0802,
    lng: -47.2089,
  },
  {
    id: 'ind-indaiatuba-clube',
    placeName: 'Indaiatuba Clube',
    aliases: ['indaiatuba clube', 'clube indaiatuba'],
    street: 'Rua Dr. Oswaldo Cruz',
    number: '40',
    neighborhood: 'Jardim Rossignatti',
    lat: -23.0903,
    lng: -47.2185,
  },
  {
    id: 'ind-bb-centro',
    placeName: 'Banco do Brasil Centro',
    aliases: [
      'banco',
      'banco do brasil',
      'banco do brasil centro',
      'bb',
      'bb centro',
      'agencia banco do brasil',
    ],
    street: 'Rua Bernardino de Campos',
    number: '555',
    neighborhood: 'Centro',
    lat: -23.0911,
    lng: -47.2144,
  },
  {
    id: 'ind-bb-estilo',
    placeName: 'Banco do Brasil Estilo',
    aliases: [
      'banco',
      'banco do brasil',
      'banco do brasil estilo',
      'bb estilo',
      'estilo',
    ],
    street: 'Rua Cerqueira César',
    number: '733',
    neighborhood: 'Centro',
    lat: -23.0888,
    lng: -47.2159,
  },
  {
    id: 'ind-itau-centro',
    placeName: 'Itaú Centro',
    aliases: [
      'banco',
      'itau',
      'banco itau',
      'itau centro',
      'banco itau centro',
    ],
    street: 'Rua Candelária',
    number: '771',
    neighborhood: 'Centro',
    lat: -23.0869,
    lng: -47.2162,
  },
  {
    id: 'ind-itau-ario-barnabe',
    placeName: 'Itaú Av. Ário Barnabé',
    aliases: [
      'banco',
      'itau',
      'banco itau',
      'itau ario barnabe',
      'itau av ario barnabe',
      'banco itau ario barnabe',
    ],
    street: 'Av. Ário Barnabé',
    number: '1499',
    neighborhood: '',
    lat: -23.1055,
    lng: -47.2248,
  },
  {
    id: 'ind-caixa-centro',
    placeName: 'Caixa Econômica Federal Centro',
    aliases: [
      'banco',
      'caixa',
      'caixa economica',
      'caixa economica federal',
      'caixa economica federal centro',
      'caixa centro',
      'cef',
    ],
    street: 'Rua Candelária',
    number: '555',
    neighborhood: 'Centro',
    lat: -23.0875,
    lng: -47.2158,
  },
  {
    id: 'ind-bradesco-centro',
    placeName: 'Bradesco Centro',
    aliases: [
      'banco',
      'bradesco',
      'banco bradesco',
      'bradesco centro',
      'banco bradesco centro',
    ],
    street: 'Praça Prudente de Moraes',
    number: '49',
    neighborhood: 'Centro',
    lat: -23.0882,
    lng: -47.2169,
  },
  {
    id: 'ind-bradesco-prime-centro',
    placeName: 'Bradesco Prime Centro',
    aliases: [
      'banco',
      'bradesco',
      'banco bradesco',
      'bradesco prime',
      'bradesco prime centro',
      'banco bradesco prime',
    ],
    street: 'Rua Candelária',
    number: '715',
    neighborhood: 'Centro',
    lat: -23.0871,
    lng: -47.2161,
  },
  {
    id: 'ind-bradesco-francisco-paula-leite',
    placeName: 'Bradesco Av. Francisco de Paula Leite',
    aliases: [
      'banco',
      'bradesco',
      'banco bradesco',
      'bradesco francisco de paula leite',
      'bradesco av francisco de paula leite',
      'bradesco paula leite',
    ],
    street: 'Av. Francisco de Paula Leite',
    number: '1719',
    neighborhood: '',
    lat: -23.0958,
    lng: -47.2244,
  },
  {
    id: 'ind-bradesco-ario-barnabe',
    placeName: 'Bradesco Av. Ário Barnabé',
    aliases: [
      'banco',
      'bradesco',
      'banco bradesco',
      'bradesco ario barnabe',
      'bradesco av ario barnabe',
      'banco bradesco ario barnabe',
    ],
    street: 'Av. Ário Barnabé',
    number: '1448',
    neighborhood: '',
    lat: -23.1052,
    lng: -47.2242,
  },
  {
    id: 'ind-adega-alemao',
    placeName: 'Adega do Alemão',
    aliases: ['adega', 'adega do alemao', 'adega alemao'],
    street: 'Rua Darcy Possan',
    number: '222',
    neighborhood: 'Parque Barnabé',
    lat: -23.0812,
    lng: -47.2341,
  },
  {
    id: 'ind-ciaei',
    placeName: 'CIAEI Indaiatuba',
    aliases: ['ciaei', 'teatro ciaei', 'centro cultural ciaei'],
    street: 'Av. Eng. Fábio Roberto Barnabé',
    number: '3665',
    neighborhood: 'Jardim Regina',
    lat: -23.1014,
    lng: -47.2286,
  },
  {
    id: 'ind-velodromo',
    placeName: 'Velódromo Municipal de Indaiatuba',
    aliases: ['velodromo', 'velodromo municipal'],
    street: 'Rua Miguel Domingues',
    number: '790',
    neighborhood: 'Jardim Regina',
    lat: -23.1032,
    lng: -47.2268,
  },
  {
    id: 'ind-itaici',
    placeName: 'Centro de Itaici',
    aliases: ['itaici', 'centro de itaici', 'igreja de itaici'],
    street: 'Av. Cel. Antônio Estanislau do Amaral',
    number: '980',
    neighborhood: 'Itaici',
    lat: -23.1120,
    lng: -47.1850,
  },
];

/**
 * Remove frases de intenção ("quero ir no...", "me leva para...", "destino é...", "vou para...")
 * e normaliza "número 420" -> "420" para buscar só o lugar/endereço.
 */
function cleanSpokenPlaceFragment(fragment: string): string {
  let text = fragment
    .trim()
    .replace(/^[\s,.;:!?-]+|[\s,.;:!?-]+$/g, '')
    .replace(/\s+/g, ' ');

  const leadingIntentPatterns: RegExp[] = [
    /^(?:oi|olá|por favor|ei|bom dia|boa tarde|boa noite)\s*,?\s*/i,
    /^(?:eu\s+)?(?:quero|queria|preciso|gostaria\s+de|vou|estou\s+indo|to\s+indo|tô\s+indo|vamos)\s+(?:ir\s+)?(?:para(?:\s+o|\s+a|\s+os|\s+as)?|pra|pro|no|na|nos|nas|em|até(?:\s+o|\s+a)?|ao|à)\s+/i,
    /^(?:pode\s+)?(?:me\s+leva|me\s+levar|me\s+leve|levar)\s+(?:para(?:\s+o|\s+a)?|pra|pro|no|na|em|até(?:\s+o|\s+a)?|ao|à)\s+/i,
    /^(?:ir|ir\s+lá|chegar)\s+(?:para(?:\s+o|\s+a)?|pra|pro|no|na|em|até(?:\s+o|\s+a)?|ao|à)\s+/i,
    /^(?:(?:o\s+)?destino(?:\s+é)?|(?:para|até)(?:\s+o|\s+a)?|pra|pro|no|na)\s+/i,
    /^(?:o|a|os|as)\s+(?=(?:centro|hospital|supermercado|mercado|shopping|rodoviária|aeroporto|parque|prefeitura|praça|upa|fatec|unimax|poupatempo|clube|ciaei|velódromo|tenda|sonda|covabra|pague|goodbom|sumerbol|cet|s[ãa]o\s+vicente|mcdonald|m[ée]qui|burger\s+king|burguer\s+king|bk|casar[ãa]o|day\s+hospital|haoc|santa\s+ign?[êe]s|bar|restaurante|z[ée]\s+ferreira|pez[ãa]o|bode|indaiatuba\s+clube|banco|ita[úu]|caixa|bradesco|santander|adega)\b)/i,
  ];

  let changed = true;
  while (changed) {
    changed = false;
    for (const pattern of leadingIntentPatterns) {
      const next = text.replace(pattern, '').trim();
      if (next !== text) {
        text = next;
        changed = true;
      }
    }
  }

  // Converte "número 420" / "nº 420" para ", 420" preservando o número falado
  text = text
    .replace(/\b(?:n[úu]mero|nº|no\.?)\s+(\d{1,5}[a-zA-Z]?)\b/gi, '$1')
    .replace(/\b(?:em\s+)?indaiatuba(?:\s*-?\s*sp)?$/i, '')
    .replace(/^[\s,.;:!?-]+|[\s,.;:!?-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (text.length > 0) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }
  return text;
}

function cleanSpokenOriginFragment(fragment: string): string {
  let text = fragment
    .trim()
    .replace(/^[\s,.;:!?-]+|[\s,.;:!?-]+$/g, '')
    .replace(/\s+/g, ' ');

  text = text
    .replace(/^(?:eu\s+)?(?:estou|tô|to|fico|moro|saindo|partindo)\s+(?:na|no|em|da|do|de)\s+/i, '')
    .replace(/^(?:aqui\s+(?:na|no|em)\s+)/i, '')
    .replace(/^(?:minha\s+origem\s+(?:é|fica)?\s*(?:na|no|em)?\s*)/i, '')
    .replace(/^(?:origem\s*:?\s*)/i, '')
    .replace(/^(?:na|no|em|da|do|de)\s+/i, '')
    .replace(/\b(?:n[úu]mero|nº|no\.?)\s+(\d{1,5}[a-zA-Z]?)\b/gi, '$1')
    .trim();

  if (text.length > 0) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }
  return text;
}

/**
 * Analisa comandos falados pelo passageiro em pt-BR.
 * Suporta tanto destino direto ("Quero ir no Hospital Dia", "Rua Adélia Philomena Mattioni 420")
 * quanto origem + destino ("Estou na Rua X e quero ir para o Centro").
 */
export function parseBrazilianVoiceRideCommand(transcript: string): ParsedVoiceRideCommand {
  const raw = (transcript || '').trim().replace(/\s+/g, ' ');
  if (!raw) {
    return { rawTranscript: '', destinationText: '' };
  }

  const originDestPatterns: RegExp[] = [
    /^(?:eu\s+)?(?:estou|tô|to|fico)\s+(?:na|no|em)\s+(.+?)\s*(?:,?\s*e\s+|\s*,\s*)(?:(?:eu\s+)?(?:quero|queria|vou|preciso|gostaria\s+de)\s+)?(?:ir\s+)?(?:para(?:\s+o|\s+a)?|pra|pro|no|na|até(?:\s+o|\s+a)?)\s+(.+)$/i,
    /^(?:eu\s+)?(?:estou|tô|to)\s+(?:na|no|em)\s+(.+?)\s+(?:(?:quero|queria|vou|preciso)\s+)?(?:ir\s+)?(?:para(?:\s+o|\s+a)?|pra|pro|no|na|até(?:\s+o|\s+a)?)\s+(.+)$/i,
    /^(?:saindo|partindo)\s+(?:da|do|de)\s+(.+?)\s*(?:,?\s*e\s+|\s+)(?:indo\s+|ir\s+)?(?:para(?:\s+o|\s+a)?|pra|pro|no|na|até(?:\s+o|\s+a)?)\s+(.+)$/i,
    /^origem\s+(?:na|no|em)?\s*(.+?)\s*(?:,|e)?\s*destino\s+(?:para|pra|pro|é)?\s*(.+)$/i,
    /^(?:da|do|de)\s+(.+?)\s+(?:para(?:\s+o|\s+a)?|pra|pro|até(?:\s+o|\s+a)?)\s+(.+)$/i,
  ];

  for (const regex of originDestPatterns) {
    const match = raw.match(regex);
    if (match && match[1] && match[2]) {
      const originCandidate = cleanSpokenOriginFragment(match[1]);
      const destCandidate = cleanSpokenPlaceFragment(match[2]);
      if (originCandidate.length >= 2 && destCandidate.length >= 2) {
        return {
          rawTranscript: raw,
          originText: originCandidate,
          destinationText: destCandidate,
        };
      }
    }
  }

  return {
    rawTranscript: raw,
    destinationText: cleanSpokenPlaceFragment(raw),
  };
}

function buildVoiceCandidate(
  id: string,
  placeName: string,
  street: string,
  houseNumber: string,
  neighborhood: string,
  lat: number,
  lng: number,
  allowMissingNeighborhood = false
): VoicePlaceCandidate | null {
  const cleanRoad =
    street
      .replace(/,\s*\d{1,5}[a-zA-Z]?\b/g, '')
      .replace(/\s+\d{1,5}[a-zA-Z]?\b/g, '')
      .trim() || street.trim();
  const safeNumber = (houseNumber || '').trim();
  const rawNeighborhood = (neighborhood || '').trim();

  if (!cleanRoad || !safeNumber) {
    return null;
  }

  if (!rawNeighborhood && !allowMissingNeighborhood) {
    return null;
  }

  const correctedNeighborhood = rawNeighborhood
    ? correctNeighborhoodForIndaiatubaStreet(cleanRoad, rawNeighborhood)
    : '';

  if (!correctedNeighborhood && !allowMissingNeighborhood) {
    return null;
  }

  const streetWithNumber = `${cleanRoad}, ${safeNumber}`;
  const fullAddress = correctedNeighborhood
    ? `${streetWithNumber} - ${correctedNeighborhood}, Indaiatuba`
    : `${streetWithNumber}, Indaiatuba`;

  return {
    id,
    placeName: placeName.trim() || streetWithNumber,
    streetWithNumber,
    neighborhood: correctedNeighborhood,
    fullAddress,
    lat,
    lng,
  };
}

function normalizeVoicePlaceKey(value: string): string {
  return normalizeTextKey(value).replace(/['’]/g, '');
}

function knownPlacesToCandidates(places: KnownIndaiatubaPlace[]): VoicePlaceCandidate[] {
  return places
    .slice(0, 15)
    .map((place) =>
      buildVoiceCandidate(
        place.id,
        place.placeName,
        place.street,
        place.number,
        place.neighborhood,
        place.lat,
        place.lng,
        true
      )
    )
    .filter((item): item is VoicePlaceCandidate => item !== null);
}

function getCombinedKnownIndaiatubaPlaces(): KnownIndaiatubaPlace[] {
  const approved = getApprovedReferencePlacesSync();
  if (!approved.length) return INDAIATUBA_KNOWN_PLACES;
  const approvedMapped: KnownIndaiatubaPlace[] = approved.map((p) => ({
    id: p.id,
    placeName: p.placeName,
    aliases: Array.from(new Set([p.placeName, p.searchTerm].filter(Boolean))),
    street: p.street,
    number: p.number,
    neighborhood: p.neighborhood,
    lat: p.lat,
    lng: p.lng,
  }));
  return [...approvedMapped, ...INDAIATUBA_KNOWN_PLACES];
}

function matchExactKnownIndaiatubaPlaces(query: string): VoicePlaceCandidate[] {
  const normQuery = normalizeVoicePlaceKey(query);
  if (!normQuery || normQuery.length < 2) return [];
  const isOnlyCentro = normQuery === 'centro';

  const exactMatches = getCombinedKnownIndaiatubaPlaces().filter((place) => {
    const normName = normalizeVoicePlaceKey(place.placeName);
    const normAliases = place.aliases.map((a) => normalizeVoicePlaceKey(a));
    if (normName === normQuery) return true;
    return normAliases.some((a) => {
      if (a === 'centro' && !isOnlyCentro) return false;
      return a === normQuery;
    });
  });

  return knownPlacesToCandidates(exactMatches);
}

function matchKnownIndaiatubaPlaces(query: string): VoicePlaceCandidate[] {
  const normQuery = normalizeVoicePlaceKey(query);
  if (!normQuery || normQuery.length < 2) return [];

  const isOnlyCentro = normQuery === 'centro';
  const queryTokens = normQuery
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !['de', 'da', 'do', 'dos', 'das', 'em', 'na', 'no'].includes(w));

  const toCandidates = knownPlacesToCandidates;

  // 1. Procura primeiro o nome inteiro / apelido exato falado
  const exactCandidates = matchExactKnownIndaiatubaPlaces(query);
  if (exactCandidates.length > 0) {
    return exactCandidates;
  }

  // 2. Se não houve nome inteiro exato, exige que TODAS as palavras relevantes faladas
  //    tenham relação real com o lugar. Nunca usa apenas a palavra "centro" para preencher lista.
  if (queryTokens.length === 0) return [];

  const isGenericCentroPlace = (id: string) =>
    id === 'ind-centro-15' || id === 'ind-centro-vargas' || id === 'ind-igreja-matriz';

  const scored: Array<{ score: number; place: KnownIndaiatubaPlace }> = [];

  for (const place of getCombinedKnownIndaiatubaPlaces()) {
    if (!isOnlyCentro && isGenericCentroPlace(place.id)) {
      // Centro da cidade / Centro Gastronômico / Matriz só aparecem se falar só "centro"
      // (ou o nome específico da rua/igreja sem a palavra genérica "centro")
      const nonCentroQuery = queryTokens.filter((t) => t !== 'centro');
      if (queryTokens.includes('centro') || nonCentroQuery.length === 0) {
        continue;
      }
    }

    const normName = normalizeVoicePlaceKey(place.placeName);
    const normStreet = normalizeVoicePlaceKey(place.street);
    const normNeighborhood = normalizeVoicePlaceKey(place.neighborhood);
    const normAliases = place.aliases
      .map((a) => normalizeVoicePlaceKey(a))
      .filter((a) => isOnlyCentro || a !== 'centro');

    let matchedTokens = 0;
    for (const token of queryTokens) {
      const hit =
        normName.includes(token) ||
        normStreet.includes(token) ||
        normNeighborhood.includes(token) ||
        normAliases.some((a) => a.includes(token));
      if (hit) matchedTokens += 1;
    }

    if (matchedTokens !== queryTokens.length) continue;

    let score = 40;
    if (normName.startsWith(normQuery) || normAliases.some((a) => a.startsWith(normQuery))) {
      score += 40;
    } else if (
      normName.includes(normQuery) ||
      normAliases.some((a) => a.includes(normQuery)) ||
      normStreet.includes(normQuery)
    ) {
      score += 25;
    }

    scored.push({ score, place });
  }

  scored.sort((a, b) => b.score - a.score);

  const topScore = scored[0]?.score ?? 0;
  const filtered =
    scored.length > 1 && topScore >= 65
      ? scored.filter((item) => item.score >= topScore - 15)
      : scored;

  return toCandidates(filtered.map((item) => item.place));
}

/**
 * Busca lugares conhecidos de Indaiatuba ou endereços reais completos (rua/av + NÚMERO + bairro).
 * Nunca inventa rua, número ou bairro.
 * Retorna até 3 opções completas para o passageiro confirmar antes de preencher o destino.
 */
export async function searchVoiceDestinationPlaces(
  cleanedQuery: string
): Promise<VoicePlaceCandidate[]> {
  const trimmed = cleanedQuery.trim();
  if (trimmed.length < 2) return [];

  await loadApprovedReferencePlaces();

  const spokenNumber = extractAddressNumber(trimmed);
  const candidates: VoicePlaceCandidate[] = [];

  const addCandidate = (candidate: VoicePlaceCandidate | null) => {
    if (!candidate) return;
    const key = normalizeTextKey(candidate.fullAddress);
    if (!candidates.some((c) => normalizeTextKey(c.fullAddress) === key)) {
      candidates.push(candidate);
    }
  };

  // 1. Verifica primeiro lugares conhecidos exatos (inclusive nomes com número, como "Clube 9" ou "9 de Julho")
  let matchedExactKnownPlace = false;
  const knownMatches = spokenNumber
    ? matchExactKnownIndaiatubaPlaces(trimmed)
    : matchKnownIndaiatubaPlaces(trimmed);
  if (knownMatches.length > 0) {
    knownMatches.forEach(addCandidate);
    matchedExactKnownPlace = true;
  }

  // 2. Se não encontrou lugar conhecido (ou falou endereço/rua), consulta Nominatim filtrado em Indaiatuba
  if (!matchedExactKnownPlace && candidates.length < 3) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3200);
      const queryWithoutNumber = spokenNumber
        ? trimmed
            .replace(new RegExp(`[,\\s]*\\b${spokenNumber}\\b`, 'i'), '')
            .trim()
        : trimmed;
      const searchQ = `${queryWithoutNumber || trimmed}, Indaiatuba`;

      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
        searchQ
      )}&addressdetails=1&limit=6&city=Indaiatuba&countrycodes=br`;

      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'Accept-Language': 'pt-BR,pt;q=0.9' },
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          const genericWords = new Set([
            'de', 'da', 'do', 'dos', 'das', 'em', 'na', 'no', 'e', 'o', 'a',
            'rua', 'av', 'avenida', 'alameda', 'praca', 'centro', 'supermercado',
            'mercado', 'loja', 'indaiatuba', 'sp',
          ]);
          const requiredTokens = normalizeTextKey(queryWithoutNumber || trimmed)
            .split(/\s+/)
            .filter((t) => t.length >= 2 && !genericWords.has(t));

          for (let i = 0; i < data.length && candidates.length < 3; i++) {
            const item = data[i];
            const lat = parseFloat(item.lat);
            const lng = parseFloat(item.lon);
            if (!isCoordsWithinIndaiatuba(lat, lng)) continue;

            const addr = item.address || {};
            const road = String(
              addr.road || addr.pedestrian || addr.avenue || addr.street || ''
            ).trim();
            if (!road) continue;

            const itemHaystack = normalizeTextKey(
              `${item.name || ''} ${road} ${item.display_name || ''}`
            );
            // Evita resultados sem relação com o nome falado
            if (
              requiredTokens.length > 0 &&
              !requiredTokens.some((tok) => itemHaystack.includes(tok))
            ) {
              continue;
            }

            const rawNumber = String(spokenNumber || addr.house_number || '').trim();
            const isAdeliaPhilomena =
              normalizeTextKey(road).includes('adelia philomena mattioni') ||
              normalizeTextKey(road).includes('philomena mattioni');
            const rawNeighborhood =
              String(
                addr.suburb ||
                  addr.neighbourhood ||
                  addr.quarter ||
                  addr.city_district ||
                  ''
              ).trim() || (isAdeliaPhilomena ? 'Jardim do Sol' : '');

            // Nunca inventa bairro ou número fictício (ex: 100 / Centro)
            if (!rawNeighborhood) continue;
            const numberToUse = rawNumber || 'S/N';

            const poiName =
              item.name && normalizeTextKey(item.name) !== normalizeTextKey(road)
                ? item.name
                : rawNumber
                ? `${road}, ${rawNumber}`
                : road;

            addCandidate(
              buildVoiceCandidate(
                `voice-nom-${item.osm_id || i}`,
                poiName,
                road,
                numberToUse,
                rawNeighborhood,
                lat,
                lng
              )
            );
          }
        }
      }
    } catch {
      // Fallback para a mesma busca usada ao digitar logo abaixo
    }
  }

  // 3. Fallback usando a mesma busca de endereços ao digitar (nome falado + Indaiatuba),
  //    ignorando apenas resultados fabricados (custom-ind-* e variações artificiais alt1/alt2).
  if (!matchedExactKnownPlace && candidates.length < 3) {
    try {
      const searchWithCity = normalizeTextKey(trimmed).includes('indaiatuba')
        ? trimmed
        : `${trimmed}, Indaiatuba`;
      const localSugs = await searchAddressAutocomplete(searchWithCity);
      const queryTokens = normalizeTextKey(trimmed)
        .split(/\s+/)
        .filter(
          (w) =>
            w.length >= 2 &&
            !['de', 'da', 'do', 'dos', 'das', 'em', 'na', 'no', 'supermercado', 'mercado', 'indaiatuba'].includes(w)
        );

      for (const sug of localSugs) {
        if (candidates.length >= 3) break;
        if (
          sug.id.startsWith('custom-ind-') ||
          sug.id.startsWith('remote-ind-alt')
        ) {
          continue;
        }
        if (!isCoordsWithinIndaiatuba(sug.lat, sug.lng)) continue;

        const road = (sug.streetName || '').trim();
        const rawNumber = String(spokenNumber || sug.streetNumber || '').trim();
        const neighborhood = (sug.neighborhood || '').trim();
        if (!road || !neighborhood) continue;

        // Ignora número '100' possivelmente fabricado pela busca remota se o usuário não falou 100
        if (
          sug.id.startsWith('remote-ind-') &&
          rawNumber === '100' &&
          spokenNumber !== '100'
        ) {
          continue;
        }

        const haystack = normalizeTextKey(
          `${sug.placeName || ''} ${sug.mainText || ''} ${sug.label || ''} ${road} ${neighborhood}`
        );
        if (
          queryTokens.length > 0 &&
          !queryTokens.every((t) => haystack.includes(t))
        ) {
          continue;
        }

        const numberToUse = rawNumber || 'S/N';
        const title = spokenNumber
          ? `${road}, ${numberToUse}`
          : (sug.placeName || sug.mainText || `${road}, ${numberToUse}`).trim();

        addCandidate(
          buildVoiceCandidate(
            `voice-sug-${sug.id}`,
            title,
            road,
            numberToUse,
            neighborhood,
            sug.lat,
            sug.lng
          )
        );
      }
    } catch {}
  }

  return matchedExactKnownPlace ? candidates.slice(0, 15) : candidates.slice(0, 5);
}

/**
 * Interrompe imediatamente qualquer fala de feedback em andamento (ex: aviso de erro).
 */
export function cancelVoiceFeedbackPtBr(): void {
  if (typeof window === 'undefined') return;
  try {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {}
}

/**
 * Fala uma mensagem curta em Português do Brasil (para feedback direto de voz ao passageiro)
 */
export function speakVoiceFeedbackPtBr(text: string): void {
  if (typeof window === 'undefined' || !text) return;
  try {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'pt-BR';
      utterance.rate = 1.02;
      utterance.pitch = 1.02;
      utterance.volume = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const ptVoice = voices.find(
        (v) =>
          v.lang.toLowerCase().includes('pt-br') ||
          v.lang.toLowerCase().includes('pt_br') ||
          v.lang.toLowerCase().startsWith('pt')
      );
      if (ptVoice) {
        utterance.voice = ptVoice;
      }

      window.speechSynthesis.speak(utterance);
    }
  } catch {}
}

let micPermissionGrantedCache = false;
let activeRecognitionStopFn: (() => void) | null = null;
let lastRecognitionStoppedAt = 0;

/**
 * Encerra imediatamente qualquer sessão ativa de reconhecimento de voz.
 */
export function stopActiveVoiceRecognition(): void {
  if (activeRecognitionStopFn) {
    const stop = activeRecognitionStopFn;
    activeRecognitionStopFn = null;
    try {
      stop();
    } catch {}
  }
}

/**
 * Verifica/solicita permissão de microfone do navegador.
 * Após a primeira liberação, evita reabrir getUserMedia a cada nova tentativa
 * para não travar o microfone no Chrome/Android ao trocar o destino.
 */
export async function ensureMicrophonePermission(): Promise<'granted' | 'denied' | 'unavailable'> {
  if (typeof navigator === 'undefined') {
    return 'unavailable';
  }

  try {
    if (navigator.permissions?.query) {
      const status = await navigator.permissions.query({
        name: 'microphone' as PermissionName,
      });
      if (status.state === 'granted') {
        micPermissionGrantedCache = true;
        return 'granted';
      }
      if (status.state === 'denied') {
        micPermissionGrantedCache = false;
        return 'denied';
      }
    }
  } catch {}

  if (micPermissionGrantedCache) {
    return 'granted';
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    return 'unavailable';
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {}
    });
    micPermissionGrantedCache = true;
    // Pequena pausa para o Android/Chrome liberar o microfone antes de iniciar o SpeechRecognition
    await new Promise((resolve) => setTimeout(resolve, 150));
    return 'granted';
  } catch (err: any) {
    const errName = String(err?.name || '').toLowerCase();
    if (
      errName.includes('notallowed') ||
      errName.includes('permissiondenied') ||
      errName.includes('security')
    ) {
      micPermissionGrantedCache = false;
      return 'denied';
    }
    return 'unavailable';
  }
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
}

/**
 * Inicia sessão única de reconhecimento de voz em pt-BR.
 * Encerra automaticamente qualquer sessão anterior antes de iniciar.
 * Retorna função de cancelamento seguro.
 */
export function startPortugueseVoiceCapture(
  callbacks: VoiceRecognitionCallbacks
): () => void {
  stopActiveVoiceRecognition();

  if (typeof window === 'undefined') {
    callbacks.onError('unsupported');
    return () => {};
  }

  const SpeechRecognitionCtor =
    (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

  if (!SpeechRecognitionCtor) {
    callbacks.onError('unsupported');
    return () => {};
  }

  let settled = false;
  let manuallyCancelled = false;
  let hasFinalResult = false;
  let errorDispatched = false;
  let retriedStart = false;
  let latestTranscript = '';
  let recognition: any = null;
  let safetyTimeout: ReturnType<typeof setTimeout> | null = null;
  let startDelayTimer: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    if (startDelayTimer) {
      clearTimeout(startDelayTimer);
      startDelayTimer = null;
    }
    if (safetyTimeout) {
      clearTimeout(safetyTimeout);
      safetyTimeout = null;
    }
    if (recognition) {
      try {
        recognition.onstart = null;
        recognition.onresult = null;
        recognition.onnomatch = null;
        recognition.onerror = null;
        recognition.onend = null;
      } catch {}
    }
    if (activeRecognitionStopFn === cancelSession) {
      activeRecognitionStopFn = null;
    }
  };

  const emitErrorOnce = (reason: 'not-understood' | 'permission-denied' | 'unsupported') => {
    if (manuallyCancelled || hasFinalResult || errorDispatched) return;
    errorDispatched = true;
    settled = true;
    lastRecognitionStoppedAt = Date.now();
    cleanup();
    callbacks.onError(reason);
  };

  const tryResolveTranscript = (rawText?: string): boolean => {
    if (settled || manuallyCancelled || hasFinalResult) return false;
    const candidate = (rawText ?? latestTranscript).trim();
    if (!candidate) return false;

    const parsed = parseBrazilianVoiceRideCommand(candidate);
    if (!parsed.destinationText) return false;

    hasFinalResult = true;
    settled = true;
    lastRecognitionStoppedAt = Date.now();
    cleanup();
    cancelVoiceFeedbackPtBr();
    if (recognition) {
      try {
        recognition.stop();
      } catch {}
    }
    callbacks.onResult(parsed);
    return true;
  };

  const startRecognitionInstance = () => {
    if (settled || manuallyCancelled || hasFinalResult) return;
    try {
      recognition = new SpeechRecognitionCtor();
      recognition.lang = 'pt-BR';
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 3;

      recognition.onstart = () => {
        if (settled || manuallyCancelled) return;
        callbacks.onListeningStart?.();
      };

      recognition.onresult = (event: any) => {
        if (settled || manuallyCancelled || hasFinalResult) return;
        let finalChunk = '';
        let interimChunk = '';

        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result?.[0]?.transcript || '';
          if (result.isFinal) {
            finalChunk += `${text} `;
          } else {
            interimChunk += `${text} `;
          }
        }

        const combined = (finalChunk || interimChunk).trim();
        if (combined) {
          latestTranscript = combined;
          callbacks.onInterimText?.(combined);
        }

        if (finalChunk.trim()) {
          if (!tryResolveTranscript(finalChunk.trim())) {
            // Se o trecho final só tinha palavras de intenção (sem destino), tenta o acumulado ou reporta erro uma vez
            if (!tryResolveTranscript()) {
              emitErrorOnce('not-understood');
            }
          }
        }
      };

      recognition.onnomatch = () => {
        if (settled || manuallyCancelled || hasFinalResult) return;
        if (tryResolveTranscript()) return;
        emitErrorOnce('not-understood');
      };

      recognition.onerror = (event: any) => {
        if (settled || manuallyCancelled || hasFinalResult) return;
        const errCode = String(event?.error || '').toLowerCase();

        // Se já houver fala transcrita, ignora erros tardios de microfone (no-speech, aborted, audio-capture, etc.)
        if (latestTranscript.trim()) {
          if (tryResolveTranscript()) return;
        }

        if (
          errCode === 'aborted' ||
          errCode === 'no-speech' ||
          errCode === 'audio-capture'
        ) {
          if (latestTranscript.trim()) {
            return;
          }
          emitErrorOnce('not-understood');
          return;
        }

        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          micPermissionGrantedCache = false;
          emitErrorOnce('permission-denied');
          return;
        }

        emitErrorOnce('not-understood');
      };

      recognition.onend = () => {
        if (settled || manuallyCancelled || hasFinalResult) return;
        if (tryResolveTranscript()) return;
        emitErrorOnce('not-understood');
      };

      safetyTimeout = setTimeout(() => {
        if (settled || manuallyCancelled || hasFinalResult) return;
        if (tryResolveTranscript()) return;
        if (recognition) {
          try {
            recognition.stop();
          } catch {}
        }
        emitErrorOnce('not-understood');
      }, 10000);

      recognition.start();
    } catch {
      if (!settled && !manuallyCancelled && !hasFinalResult) {
        if (tryResolveTranscript()) return;
        if (!retriedStart) {
          retriedStart = true;
          cleanup();
          activeRecognitionStopFn = cancelSession;
          startDelayTimer = setTimeout(() => {
            startDelayTimer = null;
            startRecognitionInstance();
          }, 200);
          return;
        }
        emitErrorOnce('not-understood');
      }
    }
  };

  const cancelSession = () => {
    if (manuallyCancelled && settled) return;
    manuallyCancelled = true;
    settled = true;
    lastRecognitionStoppedAt = Date.now();
    cleanup();
    if (recognition) {
      try {
        recognition.abort();
      } catch {
        try {
          recognition.stop();
        } catch {}
      }
    }
  };

  activeRecognitionStopFn = cancelSession;

  const elapsedSinceLastStop = Date.now() - lastRecognitionStoppedAt;
  if (lastRecognitionStoppedAt > 0 && elapsedSinceLastStop < 180) {
    startDelayTimer = setTimeout(() => {
      startDelayTimer = null;
      startRecognitionInstance();
    }, 180 - elapsedSinceLastStop);
  } else {
    startRecognitionInstance();
  }

  return cancelSession;
}
